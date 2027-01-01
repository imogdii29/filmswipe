{
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
/* Kein Ranzoomen: Safari hört nicht zuverlässig auf das viewport-Tag, deshalb auch hier (Doppeltipp: style.css, touch-action) */
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault(), {passive:false}));
/* ---- Vibration ----
   Android: navigator.vibrate. Das iPhone kennt das nicht, dort klickt nur ein echter iOS-Schalter (<input switch>), wenn der Finger selbst darauf tippt
   (seit iOS 26.5; WebKit: CheckboxSwitch.cpp). Deshalb liegt in jedem Knopf ein durchsichtiges <label>, das einen gemeinsamen, versteckten Schalter umlegt.
   Von allein (Intro) oder beim Wischen geht es auf neuen iPhones nicht. */
const HZ_SEL = 'button,a[href^="#"]:not([href="#"])';
const hzTap = document.createElement('label');               // für buzz() auf älteren iPhones
let hzOn = false;
const buzz = (ms = 10) => { try{ if (navigator.vibrate) navigator.vibrate(ms); else if (hzOn) hzTap.click() }catch{} };
if (navigator.vibrate) document.addEventListener('click', e => { const b = e.target.closest?.(HZ_SEL); if (b && !b.disabled) buzz() }, true);
else if ('switch' in HTMLInputElement.prototype && navigator.maxTouchPoints > 0){
  hzOn = true; document.documentElement.classList.add('hzon');
  const sw = document.createElement('input'); sw.type = 'checkbox'; sw.setAttribute('switch', ''); sw.id = 'hzsw'; sw.tabIndex = -1; sw.setAttribute('aria-hidden', 'true');
  ['click', 'input', 'change'].forEach(t => sw.addEventListener(t, e => e.stopPropagation()));
  hzTap.htmlFor = 'hzsw'; hzTap.hidden = true; document.body.append(sw, hzTap);
  const add = h => {
    if (h.lastElementChild?.className === 'hz' || (h.form && h.type === 'submit')) return;      // Absende-Knöpfe bleiben, wie sie sind
    h.querySelector(':scope>.hz')?.remove();
    const l = document.createElement('label'); l.className = 'hz'; l.htmlFor = 'hzsw'; l.setAttribute('aria-hidden', 'true'); h.append(l);
  };
  const scan = n => { if (n.nodeType !== 1) return; if (n.matches(HZ_SEL)) add(n); n.querySelectorAll(HZ_SEL).forEach(add) };
  scan(document.body);
  new MutationObserver(l => l.forEach(m => { const h = m.target.closest?.(HZ_SEL); if (h) add(h); m.addedNodes.forEach(scan) })).observe(document.body, {childList:true, subtree:true});
  // Das <label> verbraucht den Tipp, Links innerhalb der App müssen deshalb selbst weiterleiten
  addEventListener('click', e => { const a = !e.defaultPrevented && e.target.closest?.('.hz')?.closest('a'); if (a) location.hash = a.getAttribute('href') });
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const UNLOCK = 5;
/* ---- Popcorn-Bewertung (icons/pop-1…5.webp): 1 ungepopptes Korn · 2 halb aufgegangen · 3 schön · 4 groß · 5 groß mit Blattgold. In der App stehen nur die Popcorns, keine Zahlen oder Wörter ---- */
/* Gespeichert wird weiter seen/loved/…; 3 Popcorns = seen mit n:3 (in der App „gut3“), seen ohne n = 4 Popcorns */
const LABEL = {seen:'Gut', loved:'Richtig gut', notseen:'Nicht gesehen', later:'Gemerkt', dismissed:'Kein Interesse', disliked:'Schlecht', okay:'Okay', gut3:'Gut'};
const RATE5 = ['disliked', 'okay', 'gut3', 'seen', 'loved'], NUM = {disliked:1, okay:2, gut3:3, seen:4, loved:5};
const pk = n => `<var class="pk p${n}"></var>`, ratingOf = r => r?.s === 'seen' && r.n === 3 ? 'gut3' : r?.s;
const pkn = n => `<span class="pkm" role="img" aria-label="${n} von 5 Popcorns">${`<var class="pk p${n}"></var>`.repeat(n)}</span>`;      // so viele, wie vergeben wurden
[1, 2, 3, 4, 5].forEach(n => { new Image().src = `icons/pop-${n}.webp` });
const ICON = {
  ...Object.fromEntries(RATE5.map(k => [k, `<i class="emo">${pk(NUM[k])}</i>`])),
  later:'<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  like:'<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z"/></svg>',
  notseen:'<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  dismissed:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>'
};

/* ---------- Speicher ---------- */
const store = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d }catch{ return d } },
  set(k, v){
    const s = JSON.stringify(v);
    try{ localStorage.setItem(k, s) }
    catch{ // Speicher voll: zuerst Caches opfern (Cover-Adressen ganz zuletzt), nie Bewertungen oder Login
      for (const x of ['fs_tmdb','fs_people','fs_fresh','fs_pjw','fs_posters']){
        if (x === k) continue;
        try{ localStorage.removeItem(x); localStorage.setItem(k, s); return }catch{}
      } }
  }
};
/* Zweiter, absturzsicherer Speicher (IndexedDB). iOS verliert bei einem Absturz der Web-App manchmal
   die letzten localStorage-Änderungen – dann holen wir Login und Bewertungen von hier zurück. */
const idb = (() => {
  let p;
  const db = () => p ||= new Promise((res, rej) => { const q = indexedDB.open('filmswipe', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error) });
  const tx = (mode, f) => db().then(d => new Promise((res, rej) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error) }));
  return {get: k => tx('readonly', o => o.get(k)).catch(() => undefined), set: (k, v) => tx('readwrite', o => v == null ? o.delete(k) : o.put(v, k)).catch(() => {})};
})();
try{ navigator.storage?.persist?.() }catch{}
const S = Object.assign({profile:{name:'',avatar:'',subs:[]}, r:{}, items:{}, key:'', intro:false}, store.get('fs_state', {}));
if (!S.key && window.TMDB_KEY) S.key = String(window.TMDB_KEY).trim();
/* Sicherung als Datei auf dem PC (nur über den lokalen Server auf localhost) */
const BACKUP = location.hostname === 'localhost';
let bkT = 0;
const pushBackup = () => { if (!BACKUP) return; clearTimeout(bkT); bkT = setTimeout(() => {
  const body = JSON.stringify(S);
  // keepalive erlaubt nur 64 KB – größere Sicherungen schlugen damit still fehl und die Datei blieb veraltet
  fetch('/api/backup', {method:'POST', headers:{'Content-Type':'application/json'}, body, keepalive: body.length < 30000}).catch(() => {});
}, 1500) };
let idbT = 0;
const idbSave = () => { clearTimeout(idbT); idbT = setTimeout(() => idb.set('state', S), 400) };      // IndexedDB kopiert selbst
/* Schwere Arbeit (großes Speichern, neu mischen) erst, wenn der Finger ein paar Momente ruht – sonst ruckelt es genau beim Ankommen auf der nächsten Karte.
   Spätestens nach 20 s und immer, bevor die App in den Hintergrund geht. Bewertungen speichern weiterhin sofort */
let actAt = -1e9; const calmQ = new Map();
['pointerdown', 'pointermove', 'wheel', 'keydown'].forEach(t => addEventListener(t, () => { actAt = performance.now() }, {passive:true, capture:true}));
function whenCalm(key, fn, ms = 1400){
  const o = calmQ.get(key) || {t0:performance.now()}; o.fn = fn; calmQ.set(key, o); if (o.t) return;
  const look = () => { const now = performance.now(); if (now - actAt < ms && now - o.t0 < 20000){ o.t = setTimeout(look, 350); return } calmQ.delete(key); o.fn() };
  o.t = setTimeout(look, 350);
}
const calmFlush = () => { for (const [k, o] of [...calmQ]){ clearTimeout(o.t); calmQ.delete(k); if (k !== 'mix') o.fn() } };
document.addEventListener('visibilitychange', () => { if (document.hidden) calmFlush() }); addEventListener('pagehide', calmFlush);
const saveCalm = () => whenCalm('save', () => save());
const save = () => { store.set('fs_state', S); idbSave(); pushBackup(); cloudPush() };
const MIG_LOVED = 1797804100000;   // 20.12.2026: altes „Gefeiert“ → „Gut“ (Nutzerwunsch); neueres „Richtig gut“ bleibt
/* „Richtig schlecht“ gibt es nicht mehr → wird überall zu „Schlecht“ (auch aus der Cloud, von älteren Versionen auf anderen Geräten) */
const migRates = st0 => { let n = 0; for (const r of Object.values(st0.r || {})){ if (r.s === 'loved' && (r.at || 0) < MIG_LOVED){ r.s = 'seen'; n++ } if (r.s === 'hated'){ r.s = 'disliked'; n++ } } return n };
if (migRates(S)) store.set('fs_state', S);
const touchP = f => { (S.pAt ||= {})[f] = Date.now() };   // Profil-Feld geändert (für den Abgleich zwischen Geräten)
const bkReady = !BACKUP ? Promise.resolve() : fetch('/api/backup').then(r => r.ok ? r.json() : null).then(b => {
  const nb = Object.keys(b?.r || {}).length, nl = Object.keys(S.r).length;
  if (b && nb > 0 && (nl === 0 || nl < nb * .5)){
    // Browser-Speicher wurde geleert -> Sicherung zurückholen
    store.set('fs_state_vor_wiederherstellung', S);
    for (const [id, r] of Object.entries(S.r)) b.r[id] = b.r[id] && b.r[id].at > r.at ? b.r[id] : r;
    b.items = Object.assign({}, b.items, S.items); mergeSn(S.sn, b); mergeSn(S.ph, b, 'ph');
    if (!b.profile?.name && S.profile.name) b.profile = S.profile;
    store.set('fs_state', b); sessionStorage.setItem('fs_restored', nb); location.reload();
    return new Promise(() => {});   // Start anhalten, gleich wird neu geladen
  } else if (nl > 0) pushBackup();
}).catch(() => {});
/* ---------- Konto & Cloud-Speicher (Supabase) ----------
   In config.js SUPABASE_URL + SUPABASE_KEY (der öffentliche „anon“-Schlüssel) eintragen.
   Die Tabelle legt supabase/setup.sql an. Jeder sieht nur seine eigenen Daten. */
const SB = {url: String(window.SUPABASE_URL || '').replace(/\/+$/, ''), key: String(window.SUPABASE_KEY || '')};
const CLOUD = !!(SB.url && SB.key);
const MAIL_CODE = window.EMAIL_CODE === true;                    // Registrierung mit 6-stelligem Code (Schalter in config.js)
let AUTH = store.get('fs_auth', null);
const AUTH_ERR = [[/invalid login/i, 'E-Mail oder Passwort stimmt nicht.'], [/already registered|already exists/i, 'Mit dieser E-Mail gibt es schon ein Konto – melde dich an.'],
  [/not confirmed/i, 'Bitte bestätige zuerst deine E-Mail (Link im Postfach).'], [/token has expired|otp.*(expired|invalid)|invalid.*(otp|token)$/i, 'Der Code stimmt nicht oder ist abgelaufen.'],
  [/email address not authorized|error sending/i, 'Die E-Mail konnte gerade nicht verschickt werden – versuch es später nochmal.'], [/only request this after/i, 'Warte kurz, bevor du einen neuen Code anforderst.'], [/password.*(6|short|characters)/i, 'Das Passwort braucht mindestens 6 Zeichen.'],
  [/database error saving new user/i, 'Der Benutzername ist leider schon vergeben – nimm einen anderen.'],
  [/valid email|invalid.*email|email.*invalid/i, 'Bitte gib eine gültige E-Mail ein.'], [/rate limit|too many/i, 'Zu viele Versuche – warte kurz.']];
async function sbAuth(path, body, tok){
  const r = await fetch(SB.url + '/auth/v1/' + path, {method:'POST', headers:{apikey:SB.key, 'Content-Type':'application/json', ...(tok ? {Authorization:'Bearer ' + tok} : {})}, body:JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok){ const m = j.msg || j.error_description || j.message || j.error || ('Fehler ' + r.status); throw new Error(AUTH_ERR.find(([re]) => re.test(m))?.[1] || m) }
  return j;
}
function setSession(j){
  const same = !j.user?.id || j.user.id === AUTH?.id;
  AUTH = {at:j.access_token, rt:j.refresh_token, exp:Date.now() + (j.expires_in || 3600) * 1000, id:j.user?.id || AUTH?.id, email:j.user?.email || AUTH?.email, un:same ? AUTH?.un : undefined};
  store.set('fs_auth', AUTH); idb.set('auth', AUTH);
}
/* Token erneuern – immer nur einmal gleichzeitig. Supabase tauscht den Refresh-Token bei jeder Erneuerung aus;
   zwei parallele Erneuerungen mit demselben alten Token haben früher zum Rauswurf geführt. */
let refreshing = null;
async function authToken(){
  if (!CLOUD || !AUTH) return null;
  if (Date.now() > AUTH.exp - 60e3){
    refreshing ||= (async () => {
      try{ setSession(await sbAuth('token?grant_type=refresh_token', {refresh_token:AUTH.rt})); return true }
      catch(e){
        // nur abmelden, wenn Supabase den Token wirklich ablehnt – bei Funklöchern einfach später nochmal
        if (/refresh token|invalid|expired|not found|revoked|abgelaufen/i.test(e.message) && !/failed to fetch|load failed|network/i.test(e.message)){ AUTH = null; store.set('fs_auth', null); idb.set('auth', null) }
        return false;
      }
      finally{ setTimeout(() => refreshing = null, 0) }
    })();
    if (!await refreshing) return null;
  }
  return AUTH?.at || null;
}
/* Beim Start: Login/Bewertungen aus IndexedDB zurückholen, falls localStorage sie verloren hat */
const idbRestore = (async () => {
  const [a, s] = await Promise.all([idb.get('auth'), idb.get('state')]);
  if (!AUTH && a?.rt){ AUTH = a; store.set('fs_auth', a) }
  else if (AUTH) idb.set('auth', AUTH);
  if (s && (Object.keys(s.r || {}).length || Object.keys(s.sn || {}).length)){
    const n = mergeState(s);
    if (s.fAsk) S.fAsk = Object.assign({}, s.fAsk, S.fAsk);
    if (n || !store.get('fs_state', null)) store.set('fs_state', S);
    if (n) idbRestore.n = n;
    if (n && window.fsStarted){ resetFr(); dirty = true; fyPurge(); route() }   // kam erst nach dem Start → Feeds trotzdem bereinigen
  }
  idbSave();
})().catch(() => {});
async function cloudPull(){
  const t = await authToken(); if (!t) return undefined;
  const r = await fetch(`${SB.url}/rest/v1/user_state?select=state,updated_at&user_id=eq.${AUTH.id}`, {headers:{apikey:SB.key, Authorization:'Bearer ' + t}});
  if (!r.ok) throw new Error('pull ' + r.status);
  return (await r.json())[0] || null;
}
let clT = 0;
async function cloudPushNow(skipPull){
  const t = await authToken(); if (!t) return false;
  if (!skipPull){ try{ const c = await cloudPull(); if (c?.state && mergeState(c.state)){ resetFr(); dirty = true; store.set('fs_state', S); if (fyPurge() && cur === 'fuerdich' && !fyBusy) renderFY(true) } }catch{} }
  const now = new Date().toISOString();
  const r = await fetch(SB.url + '/rest/v1/user_state', {method:'POST', headers:{apikey:SB.key, Authorization:'Bearer ' + t, 'Content-Type':'application/json', Prefer:'resolution=merge-duplicates,return=minimal'},
    body:JSON.stringify({user_id:AUTH.id, state:S, updated_at:now})});
  if (r.ok){ S.syncAt = now; store.set('fs_state', S) }
  return r.ok;
}
function cloudPush(){ if (!CLOUD || !AUTH) return; clearTimeout(clT); clT = setTimeout(() => cloudPushNow().catch(() => {}), 2000) }
/* Rückkehr vom Bestätigungs-Link aus der E-Mail: Sitzung aus der Adresse übernehmen */
const authFromLink = (async () => {
  if (!CLOUD || !/access_token=/.test(location.hash)) return false;
  const q = new URLSearchParams(location.hash.slice(1));
  window.history.replaceState(null, '', location.pathname + location.search + '#fuerdich');
  try{
    const u = await (await fetch(SB.url + '/auth/v1/user', {headers:{apikey:SB.key, Authorization:'Bearer ' + q.get('access_token')}})).json();
    setSession({access_token:q.get('access_token'), refresh_token:q.get('refresh_token'), expires_in:+q.get('expires_in') || 3600, user:u});
    sessionStorage.setItem('fs_confirmed', '1');
    return true;
  }catch{ return false }
})();
/* Cloud-Stand mit diesem Gerät zusammenführen: pro Titel gewinnt die neuere Bewertung */
function mergeState(c){
  if (!c) return 0;
  let n = 0;
  S.del ||= {};
  for (const [id, t] of Object.entries(c.del || {})) if (t > (S.del[id] || 0)){ S.del[id] = t; if (S.r[id] && (S.r[id].at || 0) < t){ delete S.r[id]; n++ } }
  for (const [id, r] of Object.entries(c.r || {})) if ((r.at || 0) > (S.del[id] || 0) && (!S.r[id] || (r.at || 0) > (S.r[id].at || 0))){ S.r[id] = r; n++ }
  if (c.shown){ S.shown ||= {d:{}, f:{}}; for (const k of ['d','f']) for (const [id, t] of Object.entries(c.shown[k] || {})) if (t > (S.shown[k][id] || 0)) S.shown[k][id] = t }
  if (c.skip){ S.skip ||= {}; for (const [id, x] of Object.entries(c.skip)) if (!S.skip[id] || x[1] > S.skip[id][1]) S.skip[id] = x }
  n += mergeSn(c.sn) + mergeSn(c.ph, S, 'ph');
  if (c.fAsk) S.fAsk = Object.assign({}, c.fAsk, S.fAsk);
  if (c.likes){ S.likes ||= {}; for (const [id, t] of Object.entries(c.likes)) if (Math.abs(t) > Math.abs(S.likes[id] || 0)) S.likes[id] = t }
  if (typeof migrateLater === 'function') migrateLater();
  for (const [id, x] of Object.entries(c.items || {})) if (!S.items[id]){ S.items[id] = dropFakeSeries(x) }
  // Profil: pro Feld gewinnt die neuere Änderung. Früher wurde ein geleertes Feld (z. B. Lieblingsfilme)
  // immer wieder aus der Cloud aufgefüllt – deshalb kam ein entfernter Film ständig zurück.
  if (c.profile){
    S.pAt ||= {};
    for (const f of ['favs','favS','favG','subs','name','avatar']){
      const cv = c.profile[f], ct = c.pAt?.[f] || 0, lt = S.pAt[f] || 0;
      const empty = v => !v || (Array.isArray(v) && !v.length);
      if (ct > lt){ S.profile[f] = cv; S.pAt[f] = ct }
      else if (!ct && !lt && empty(S.profile[f]) && !empty(cv)) S.profile[f] = cv;
    }
  }
  if (c.intro) S.intro = true;
  migRates(S);
  migrateSeen();
  n += mergeTwins();
  return n;
}
async function syncFromCloud(){
  try{
    const c = await cloudPull();
    if (c === undefined) return;
    if (!c){ await cloudPushNow(); return }                    // neues Konto: Daten von diesem Gerät hochladen
    if (S.syncAt && c.updated_at <= S.syncAt) return;          // nichts Neues von anderen Geräten
    const n = mergeState(c.state);
    S.syncAt = c.updated_at; store.set('fs_state', S); idbSave(); pushBackup();
    await cloudPushNow(true);
    if (n){ resetFr(); dirty = true; cleanDeck(); fyPurge(); route() }   // neue Bewertungen von anderen Geräten sofort übernehmen
  }catch(e){ /* offline – später nochmal */ }
}
const PC = store.get('fs_posters', {});      // Cover-Cache
const TM = store.get('fs_tmdb', {});         // TMDB/JustWatch-Details – liegen jetzt in IndexedDB (localStorage war zu klein)
let pcT = 0; const savePC = () => { clearTimeout(pcT); pcT = setTimeout(() => store.set('fs_posters', PC), 500) };
const tmReady = idb.get('tmdb').then(v => { if (v) for (const k in v) if (!(k in TM)) TM[k] = v[k] }).catch(() => {});
let tmT = 0;
const saveTM = () => { clearTimeout(tmT); tmT = setTimeout(() => whenCalm('tm', () => tmReady.then(() => {
  const ks = Object.keys(TM); if (ks.length > 700) ks.slice(0, ks.length - 600).forEach(k => delete TM[k]);
  idb.set('tmdb', TM);
}), 2500), 1000) };
if (localStorage.getItem('fs_tmdb')){ localStorage.removeItem('fs_tmdb'); saveTM() }

const CAT = new Map(CATALOG.map(i => [i.id, i]));
const POOL = new Map();                       // TMDB-Trends & Empfehlungen (nicht gespeichert)
const item = id => CAT.get(id) || S.items[id] || POOL.get(id);
const st = id => ratingOf(S.r[id]);
const WATCH = s => s==='seen'||s==='loved'||s==='disliked'||s==='okay'||s==='gut3';
const isWatched = id => WATCH(st(id));
const typeName = it => it.k === 'tv' ? 'Serie' : 'Film';

/* Staffeln einzeln bewertet: S.sn[Serie][Staffel] = [Popcorns 1–5 oder 0 = entfernt, wann]. Unabhängig von der Bewertung der ganzen Serie; pro Staffel gewinnt die neuere Änderung */
const snOf = (id, n) => S.sn?.[id]?.[n]?.[0] || 0, hasSn = id => Object.values(S.sn?.[id] || {}).some(x => x[0]);
function setSn(it, n, v){ ((S.sn ||= {})[it.id] ||= {})[n] = [v, Date.now()]; save() }
function mergeSn(from, to = S, key = 'sn'){ let c = 0; for (const [id, l] of Object.entries(from || {})) for (const [n, x] of Object.entries(l)){ const m = (to[key] ||= {})[id] ||= {}; if (x[1] > (m[n]?.[1] || 0)){ m[n] = x; c++ } } return c }

function slim(it){ const {id,t,o,y,k,g,a,p,pv,f,n,w,dw,pop,poster,tmdb,fname} = it; return {id,t,o,y,k,g,a,p,pv,f,n,w,dw,pop,poster,tmdb,fname} }
/* r.w = wann zuletzt geschaut (nur bei Filmen, die nach dem Einrichten dazukamen, nicht beim schnellen „Filme bewerten“) */
function setStatus(it, s, fresh){
  if (!CAT.has(it.id)){ if (!S.items[it.id]) resetFr(); S.items[it.id] = slim(it) }
  const old = S.r[it.id], w = !WATCH(s) ? undefined : fresh ? Date.now() : old?.w, o = WATCH(s) && WATCH(old?.s) ? old.o || old.at : 0;      // o = Platz in der Sammlung: Neu bewertet bleibt der Film da, wo er war
  if (s){ S.r[it.id] = {...(s === 'gut3' ? {s:'seen', n:3} : {s}), at: Date.now(), ...(w !== undefined && {w}), ...(o && {o})}; if (S.del) delete S.del[it.id] } else { delete S.r[it.id]; (S.del ||= {})[it.id] = Date.now() }
  if (WATCH(s) && (S.likes?.[it.id] || 0) > 0) S.likes[it.id] = -Date.now();     // geschaut → fliegt von der Watchlist
  save(); dirty = true;
}
/* Gerade erst geschaut? Alles von der Watchlist, sonst nur was man in Suche oder Profil neu bewertet. Bei „Für dich“ kennt man den Titel meist schon länger */
const isFresh = (it, s) => WATCH(s) && !isWatched(it.id) && cur !== 'entdecken' && ((S.likes?.[it.id] || 0) > 0 || cur === 'suche' || cur === 'profil');
/* Früher bewertete Watchlist-Filme nachtragen: Beim Bewerten flog der Titel im selben Moment von der Watchlist (w === 0 = von Hand rausgenommen) */
function migrateSeen(){ for (const [id, r] of Object.entries(S.r)) if (r.w === undefined && WATCH(r.s) && S.likes?.[id] < 0 && Math.abs(-S.likes[id] - r.at) < 1000) r.w = r.at }
/* Reihen-Index (Katalog + Wikidata + gespeicherte Titel), wird bei Bedarf neu gebaut */
let frIdx = null;
const resetFr = () => { frIdx = null };
function members(it){
  if (!it.f) return [];
  if (!frIdx){
    frIdx = new Map();
    const add = x => { if (!x.f) return; const l = frIdx.get(x.f) || []; if (!l.some(y => y.id === x.id)) l.push(x); frIdx.set(x.f, l) };
    CATALOG.forEach(add); POOL.forEach(add); Object.values(S.items).forEach(x => add(item(x.id)));
    frIdx.forEach(l => l.sort((a,b) => (a.n||99)-(b.n||99) || a.y-b.y));
  }
  return frIdx.get(it.f) || [];
}
/* Wikidata nennt auch Bestenlisten, Studio-Listen, Film-Universen und lose Themen-Trilogien „Reihe“.
   Das sind keine Teile 1, 2, 3 → Reihe weglassen (die echte Reihe kommt dann bei Bedarf von TMDB). */
const NOSERIES = /^liste\b|^list of|^(spiel)?filme (der|von)\b|greatest|\b100\b|\bbest(en)?\b|universum?\b|universe\b|-drama$|^(rache|liebes|amerika|leid, tod, schuld|mexiko)-trilogie|roter vorhang|apocalypse trilogy|^frontline$/i;
const NOSERIES_ID = new Set(['wd:Q26705935', 'wd:Q65071834', 'wd:Q51964873', 'wd:Q104643359']);   // Listen ohne brauchbaren Namen
const fakeSeries = x => !!x.f && x.f.startsWith('wd:') && (NOSERIES_ID.has(x.f) || NOSERIES.test(x.fname || '') || x.n > 40);
function dropFakeSeries(x){ if (fakeSeries(x)){ delete x.f; delete x.fname; delete x.n } return x }
/* Ist das derselbe Film, nur aus einer anderen Quelle (Katalog, Wikidata, TMDB)? Vorsichtig: gleiche Quelle oder andere TMDB-Nummer = anderer Film */
const srcOf = it => CAT.has(it.id) ? 'cat' : it.id.split(':')[0];
const TNO = {};                                // Titel-id → TMDB-Nummer (dauerhaft gemerkt, siehe loadTmdbNos)
const tmdbNo = it => it.tmdb || TNO[it.id] || TM['id:' + it.id] || null;
function sameFilm(a, b){
  if (a.id === b.id || a.k !== b.k || srcOf(a) === srcOf(b)) return false;
  const ta = tmdbNo(a), tb = tmdbNo(b);
  if (ta && tb) return ta === tb;
  if (!a.y || !b.y || Math.abs(a.y - b.y) > 1) return false;
  const nb = [b.t, b.o].filter(Boolean).map(norm).filter(Boolean);
  return [a.t, a.o].filter(Boolean).some(t => nb.includes(norm(t)));
}
/* Doppelt gespeicherte Filme zusammenlegen: ein Eintrag bleibt, die neueste Bewertung zählt (gesehen schlägt „nicht gesehen“) */
function mergeTwins(){
  const L = S.likes ||= {}, del = S.del ||= {};
  const all = [...new Set([...Object.keys(S.r), ...Object.keys(L).filter(id => L[id] > 0)])].map(item).filter(Boolean)
    .sort((a, b) => CAT.has(b.id) - CAT.has(a.id) || !!S.r[b.id] - !!S.r[a.id]);
  const byT = new Map(); let n = 0;
  for (const it of all){
    const ks = [...new Set([it.t, it.o].filter(Boolean).map(norm))];
    const keep = ks.flatMap(k => byT.get(k) || []).find(x => sameFilm(x, it));
    if (!keep){ ks.forEach(k => byT.set(k, [...(byT.get(k) || []), it])); continue }
    const a = S.r[keep.id], b = S.r[it.id], now = Date.now();
    if (b && (!a || WATCH(b.s) > WATCH(a.s) || (WATCH(b.s) === WATCH(a.s) && (b.at || 0) > (a.at || 0))))
      S.r[keep.id] = {...b, at: Math.max(b.at || 0, (a?.at || 0) + 1, (del[keep.id] || 0) + 1)};
    if (b){ delete S.r[it.id]; del[it.id] = now }
    if (S.sn?.[it.id]) mergeSn({[keep.id]:S.sn[it.id]});
    if (S.ph?.[it.id]) mergeSn({[keep.id]:S.ph[it.id]}, S, 'ph');
    if (L[it.id] > 0){ if (!(L[keep.id] > 0)) L[keep.id] = L[it.id]; L[it.id] = -now }
    if (isWatched(keep.id) && L[keep.id] > 0) L[keep.id] = -now;
    for (const f of ['favs', 'favS']) if (S.profile[f]?.includes(it.id)){ S.profile[f] = [...new Set(S.profile[f].map(x => x === it.id ? keep.id : x))]; touchP(f) }
    n++;
  }
  return n;
}
const frName = it => it.fname || FRANCHISES[it.f] || '';

/* ---------- Cover ---------- */
const inflight = {};
const WIKI = 'https://en.wikipedia.org';
async function wikiThumb(key, base=WIKI){
  const r = await fetch(base + '/api/rest_v1/page/summary/' + encodeURIComponent(key.replace(/ /g,'_')));
  if (!r.ok) return null;
  const j = await r.json();
  if (j.type === 'disambiguation') return null;
  const u = j.originalimage?.source || j.thumbnail?.source;
  return u && !/\.svg/i.test(u) ? u : null;
}
async function wikiFind(title, year, tv){
  const q = `${title} ${year||''} ${tv ? 'television series' : 'film'}`;
  const r = await fetch(WIKI + '/w/rest.php/v1/search/page?limit=5&q=' + encodeURIComponent(q));
  if (!r.ok) return null;
  const j = await r.json();
  const re = tv ? /series|show/i : /film/i;
  const hit = (j.pages||[]).find(p => re.test(p.description||'')) || (j.pages||[])[0];
  return hit ? wikiThumb(hit.key) : null;
}
async function tvmazeImg(title){
  const r = await fetch('https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(title));
  if (!r.ok) return null;
  const j = await r.json();
  return j.image?.original || j.image?.medium || null;
}
/* Notfall: Plakat/Bild direkt aus Wikidata (P3383 Filmplakat, P18 Bild) */
async function wdImage(qid){
  const j = await (await fetch(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${qid}&format=json&origin=*`)).json();
  const f = ['P3383','P18','P154'].map(p => j.claims?.[p]?.[0]?.mainsnak?.datavalue?.value).find(Boolean);
  return f && !/\.svg$/i.test(f) ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=500` : null;
}
// fehlgeschlagene Cover einmalig neu versuchen (neue Quellen)
if (!localStorage.getItem('fs_pcv3')){ for (const k in PC) if (!PC[k]) delete PC[k]; savePC(); localStorage.setItem('fs_pcv3','1') }
/* Scharfe Cover von JustWatch (bis 718 px statt der kleinen Wikipedia-Bilder).
   Bis zu 8 Titel in einer Anfrage, 3 Anfragen gleichzeitig → auch bei schlechtem Netz schnell. */
const JWP = store.get('fs_pjw', {});                 // id → wann JustWatch kein Cover hatte (14 Tage nicht neu fragen)
let jwpS = 0; const saveJWP = () => { clearTimeout(jwpS); jwpS = setTimeout(() => store.set('fs_pjw', JWP), 800) };
const isHQ = u => !!u && (u.includes('{profile}') || u.includes('image.tmdb.org'));
const jwNo = it => JWP[it.id] > Date.now() - 14 * 864e5, jwTry = it => !!S.key || (!jwNo(it) && !JW_OFF);      // mit TMDB lohnt sich der Versuch immer
const JWQP = 'objectType content(country:$c,language:$l){title originalTitle originalReleaseYear externalIds{wikidataId} posterUrl}';
function jwPick(it, edges){
  const qid = it.id.startsWith('wd:') ? it.id.slice(3) : null, tv = it.k === 'tv';
  const names = [it.t, it.o].filter(Boolean).map(norm);
  let best = null, bs = 0;
  for (const {node:n} of edges || []){
    const ct = n.content || {}, ty = n.objectType === 'SHOW';
    let sc = 0;
    if (qid && ct.externalIds?.wikidataId === qid) sc = 10;
    else {
      if (!names.includes(norm(ct.title || '')) && !names.includes(norm(ct.originalTitle || ''))) continue;
      if (it.k && ty !== tv) continue;
      if (it.y && ct.originalReleaseYear && Math.abs(ct.originalReleaseYear - it.y) > 1) continue;
      sc = 5 + (it.y === ct.originalReleaseYear ? 1 : 0);
    }
    if (sc > bs){ bs = sc; best = n }
  }
  return best;
}
const jwImg = p => p ? 'https://images.justwatch.com' + p.replace('{format}', 'webp') : null;
let jwpQ = [], jwpT = 0, jwpRun = 0;
function jwPoster(it){
  const qs = [...new Set([it.t, it.o].filter(Boolean))];
  return new Promise(res => {
    jwpQ.push({it, q:qs.shift(), rest:qs, res});
    clearTimeout(jwpT);
    if (jwpQ.length >= 8) jwpFlush(); else jwpT = setTimeout(jwpFlush, 25);
  });
}
async function jwpFlush(){
  if (!jwpQ.length) return;
  if (jwpRun >= 3) return;                            // läuft gerade voll – geht weiter, sobald eine Anfrage fertig ist
  const batch = jwpQ.splice(0, 8);
  jwpRun++;
  try{
    const query = `query($c:Country!,$l:Language!){${batch.map((b, i) => `a${i}:popularTitles(country:$c,first:5,filter:{searchQuery:${JSON.stringify(b.q)}}){edges{node{${JWQP}}}}`).join(' ')}}`;
    const d = (await jwFetch(JSON.stringify({query, variables:{c:'DE', l:'de'}})))?.data || {};
    batch.forEach((b, i) => {
      const u = jwImg(jwPick(b.it, d['a' + i]?.edges)?.content?.posterUrl);
      if (u) return b.res(u);
      if (b.rest.length){ b.q = b.rest.shift(); jwpQ.unshift(b); return }   // mit Originaltitel nochmal
      b.res(null);
    });
  }catch{ batch.forEach(b => b.res(undefined)) }      // Netzfehler → später nochmal
  finally{ jwpRun--; if (jwpQ.length) jwpFlush() }
}
const posterKnown = it => it.poster || PC[it.id] || null;
function poster(it, big = true){ return posterRaw(it).then(u => smallImg(u, big)) }
function posterRaw(it){
  if (!it) return Promise.resolve(null);
  if (it.poster) return Promise.resolve(it.poster);
  const c = PC[it.id];
  if (isHQ(c)) return Promise.resolve(c);
  const tryJW = jwTry(it);
  if (c !== undefined && !tryJW) return Promise.resolve(c || null);
  if (inflight[it.id]) return inflight[it.id];
  return inflight[it.id] = (async () => {
    let u = null;
    try{
      if (S.key){ try{ u = (await detailsBase(it))?.poster || null }catch{} }   // mit TMDB-Schlüssel: scharfe TMDB-Cover
      if (!u && !jwNo(it) && !JW_OFF){
        const j = await jwPoster(it);
        if (j) u = j; else if (j === null){ JWP[it.id] = Date.now(); saveJWP() }
      }
      if (!u && c !== undefined) return c || null;     // altes (kleineres) Cover behalten
      if (!u && it.k === 'tv') u = await tvmazeImg(it.o || it.t);
      else if (!u && it.w) u = await wikiThumb(it.w);
      if (!u && it.dw) u = await wikiThumb(it.dw, 'https://de.wikipedia.org');
      if (!u) u = await wikiFind(it.o || it.t, it.y, it.k === 'tv');
      if (!u && it.id.startsWith('wd:')) u = await wdImage(it.id.slice(3));
    }catch{ delete inflight[it.id]; return null }        // Netzfehler: nicht cachen
    PC[it.id] = u || ''; savePC();
    return u;
  })();
}
const hue = s => [...String(s)].reduce((h,c) => (h*31 + c.charCodeAt(0)) % 360, 7);
const phHTML = (it, cls='ph') => `<div class="${cls} phx" style="--h1:${hue(it.t)};--h2:${(hue(it.t)+50)%360}"><small>${esc(it.k==='tv'?'SERIE':'FILM')}${it.y?' · '+esc(it.y):''}</small><b>${esc(it.t)}</b><i>FilmSwipe</i></div>`;
const phCls = cls => cls === 'poster' ? 'ph' : cls + ' ph';
/* Unscharfer Hintergrund bei „Für dich“: einmal aus dem winzigen Poster gerechnet statt live weichgezeichnet. Vier bildschirmgroße Weichzeichner, die sich mitbewegen, waren der größte Bremser beim Wischen */
const SBG = new Map();
function softBg(card, u){
  if (!u?.includes('image.tmdb.org')) return false;
  const bg = card.querySelector('.bg'), k = u.replace(/\/w\d+\//, '/w92/'); if (!bg || bg.dataset.k === k) return true; bg.dataset.k = k;
  const put = d => { if (bg.dataset.k !== k) return; bg.classList.toggle('sb', !!d); bg.style.backgroundImage = `url("${d || u}")` };
  if (SBG.has(k)){ put(SBG.get(k)); return true }
  const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
  im.onerror = () => put(null);
  im.onload = () => { let d = null; try{
    let c = im; for (const [w, h] of [[24, 36], [10, 15], [20, 30], [40, 60], [80, 120]]){ const n = document.createElement('canvas'); n.width = w; n.height = h; const x = n.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); c = n }
    const x = c.getContext('2d'); x.fillStyle = 'rgba(7,5,6,.6)'; x.fillRect(0, 0, 80, 120); d = c.toDataURL('image/jpeg', .9) }catch{}
    if (d){ SBG.set(k, d); if (SBG.size > 80) SBG.delete(SBG.keys().next().value) } put(d) };
  im.src = k; return true;
}
const setBg = (img, u, force) => { const card = img.closest('.cardx,.fyc'), bg = card?.querySelector('.bg'); if (card?.classList.contains('fyc') && softBg(card, u)) return; if (bg && (force || !bg.style.backgroundImage)) bg.style.backgroundImage = `url("${u}")` };
/* Anderes oder schärferes Plakat für eine Kachel: nie vor den Augen tauschen, es hat oft einen anderen Ausschnitt und das Poster scheint dann kurz zu wachsen oder zu schrumpfen.
   Ist die Kachel gerade zu sehen, wird erst getauscht, wenn sie aus dem Bild gescrollt ist */
const swapQ = new WeakMap(), swapIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting || !e.target.isConnected) return; const u = swapQ.get(e.target); swapIO.unobserve(e.target); swapQ.delete(e.target); if (u && e.target.src !== u) e.target.src = u }), {rootMargin:'40px'}) : null;
function swapTile(img, u){
  if (!img.complete || !img.naturalWidth){ img.src = u; return }        // noch gar nichts zu sehen
  if (swapIO){ swapQ.set(img, u); swapIO.observe(img) }
}
/* Elemente mit data-pid (Lade-Schimmer) bekommen ihr Cover nachgeladen, Bilder mit data-up werden schärfer */
function fillPosters(root){
  if (wxIO) root.querySelectorAll('.gi[data-id],.res[data-id]').forEach(x => wxIO.observe(x));
  root.querySelectorAll('[data-pid]').forEach(el => {
    const it = item(el.dataset.pid), cls = el.dataset.cls || 'poster'; el.removeAttribute('data-pid'); if (!it) return;
    const none = () => { if (el.isConnected) el.outerHTML = phHTML(it, phCls(cls)) };
    poster(it, el.dataset.sz || cls === 'poster').then(u => {
      if (!el.isConnected) return;
      if (!u) return none();
      const img = new Image(); img.alt = ''; img.className = cls + ' fin'; img.referrerPolicy = 'no-referrer'; img.draggable = false;
      img.onload = () => { if (el.isConnected){ el.replaceWith(img); setBg(img, u) } };
      img.onerror = none;
      img.src = u;
    });
  });
  root.querySelectorAll('img[data-up]').forEach(img => {
    const it = item(img.dataset.up); img.removeAttribute('data-up'); if (!it) return;
    posterRaw(it).then(raw => {
      if (!isHQ(raw)) return;
      const u = smallImg(raw, img.closest('.dhimg') ? 'xl' : img.classList.contains('poster'));
      const pre = new Image(); pre.referrerPolicy = 'no-referrer';
      pre.onload = () => { if (!img.isConnected) return; if (!img.closest('.fyc,.cardx,.dhimg')) return swapTile(img, u); img.src = u; setBg(img, u, true) };
      pre.src = u;
    });
  });
}
/* Vorladen: Cover-Adressen (und auf Wunsch die Bilder) holen, bevor man hinschaut */
function warmPosters(list, big, imgs = true){
  for (const it of list) if (it) poster(it, big).then(u => { if (u && imgs){ const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = u } });
}
/* Wikimedia-Originale können 4000+ Pixel groß sein → auf 960 px verkleinert laden (spart viel Arbeitsspeicher).
   JustWatch: groß 718 px, klein 332 px (Raster, Liste). TMDB: Karten 780 px, Film-Fenster 1280 px, Raster 342 px – so viel, wie ein Handy mit dreifacher Pixeldichte wirklich zeigt */
const WMH = {commons:'commons.wikimedia.org', en:'en.wikipedia.org', de:'de.wikipedia.org'};
function smallImg(u, big = true){
  if (!u) return u;
  if (u.includes('static.tvmaze.com') && !big) return u.replace(/\/(original_untouched|large_portrait)\//, '/medium_portrait/');
  if (u.includes('{profile}')) return u.replace('{profile}', big ? 's718' : 's332');
  if (u.includes('image.tmdb.org')) return u.replace('/w500/', big === 'xl' ? '/w1280/' : big ? '/w780/' : '/w342/');
  if (!u.includes('upload.wikimedia.org')) return u;
  const W = big === 'xl' ? 960 : big ? 640 : 400;          // Raster-Kacheln brauchen keine 960 px → am Handy viel schneller
  const t = u.match(/^(.*\/thumb\/.*\/)(\d+)px-([^/]+)$/);
  if (t) return +t[2] > W ? `${t[1]}${W}px-${t[3]}` : u;
  const m = u.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/(commons|en|de)\/[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)$/);
  return m ? `https://${WMH[m[1]]}/wiki/Special:FilePath/${m[2]}?width=${W}` : u;
}
const knownPoster = (it, big = true) => smallImg(posterKnown(it), big);
/* Bild sofort, solange es lädt: Schimmer wie bei TikTok statt grauer Fläche */
const posterSlot = (it, cls='poster', sz) => { const big = sz || cls === 'poster', raw = posterKnown(it), u = smallImg(raw, big);
  return u ? `<img class="${cls} ld" src="${esc(u)}" alt="" referrerpolicy="no-referrer" draggable="false"${cls === 'gimg' ? ' loading="lazy"' : ''} onload="this.classList.add('ok')"${!isHQ(raw) && jwTry(it) ? ` data-up="${esc(it.id)}"` : ''}>`
           : `<div data-pid="${esc(it.id)}" data-cls="${cls}"${sz ? ` data-sz="${sz}"` : ''} class="${phCls(cls)} skel"></div>` };

/* ---------- TMDB (optional) ---------- */
const TMDB_GENRES = {28:['Action'],12:['Abenteuer'],16:['Animation'],35:['Komödie'],80:['Krimi'],99:['Doku'],18:['Drama'],10751:['Familie'],14:['Fantasy'],36:['Historie'],27:['Horror'],10402:['Musical'],9648:['Mystery'],10749:['Romantik'],878:['Sci-Fi'],53:['Thriller'],10752:['Krieg'],37:['Western'],10759:['Action','Abenteuer'],10765:['Sci-Fi','Fantasy'],10762:['Familie'],10768:['Krieg'],10764:['Reality'],10767:['Talk'],10763:['News'],10766:['Drama']};
async function tmdb(path, params={}){
  const u = new URL('https://api.themoviedb.org/3' + path);
  u.searchParams.set('language','de-DE');
  for (const [k,v] of Object.entries(params)) u.searchParams.set(k, v);
  const h = {};
  if (S.key.length > 40) h.Authorization = 'Bearer ' + S.key; else u.searchParams.set('api_key', S.key);
  const r = await fetch(u, {headers:h});
  if (!r.ok) throw new Error('TMDB ' + r.status);
  return r.json();
}
function fromTmdb(x, kind){
  kind = x.media_type || kind;
  if (kind !== 'movie' && kind !== 'tv') return null;
  const g = [...new Set((x.genre_ids || (x.genres||[]).map(z=>z.id)).flatMap(id => TMDB_GENRES[id]||[]))];
  return {id:`tmdb:${kind}:${x.id}`, tmdb:x.id, k:kind, t:x.title||x.name, o:x.original_title||x.original_name, y:+(x.release_date||x.first_air_date||'').slice(0,4)||null,
    g, a:[], p:x.overview||'', poster:x.poster_path ? 'https://image.tmdb.org/t/p/w500'+x.poster_path : null, pop:x.popularity||0, votes:x.vote_count||0, va:x.vote_average||0};
}
const catKeys = new Set(CATALOG.map(c => norm(c.o)+'|'+c.y));
const dupOfCatalog = x => [x.y, x.y-1, x.y+1].some(y => catKeys.has(norm(x.o)+'|'+y)) || CATALOG.some(c => norm(c.t) === norm(x.t) && Math.abs(c.y-(x.y||0)) <= 1);
async function tmdbId(it){
  if (it.tmdb) return it.tmdb;
  const own = /^tmdb:(?:movie|tv):(\d+)$/.exec(it.id); if (own) return +own[1];
  const c = TM['id:'+it.id]; if (c !== undefined && c !== null) return c;
  const tv = it.k === 'tv';
  if (it.id.startsWith('wd:')){
    try{
      const j = await (await fetch(`${WD}/w/api.php?action=wbgetclaims&entity=${it.id.slice(3)}&property=${tv ? 'P4983' : 'P4947'}&format=json&origin=*`)).json();
      const v = Object.values(j.claims||{})[0]?.[0]?.mainsnak?.datavalue?.value;
      if (v){ TM['id:'+it.id] = +v; saveTM(); return +v }
      const f = await tmdb('/find/' + it.id.slice(3), {external_source:'wikidata_id'}), w = (tv ? f.tv_results : f.movie_results)?.[0]?.id;
      if (w){ TM['id:'+it.id] = w; saveTM(); return w }
    }catch{}
  }
  // erst mit Jahr, dann ohne (Quellen liegen manchmal ein Jahr auseinander) – ohne Jahr zählt nur derselbe Titel
  const names = [...new Set([it.o, it.t].filter(Boolean))], keys = names.map(norm).filter(Boolean), yr = x => +(x.release_date || x.first_air_date || '').slice(0, 4);
  for (const y of it.y ? [it.y, 0] : [0]) for (const query of names){
    const l = (await tmdb(tv ? '/search/tv' : '/search/movie', {query, ...(y ? {[tv ? 'first_air_date_year' : 'year']:y} : {})})).results || [];
    const id = (l.find(x => [x.title, x.name, x.original_title, x.original_name].some(n => n && keys.includes(norm(n))) && (!it.y || Math.abs(yr(x) - it.y) <= 1)) || (y ? l[0] : null))?.id;
    if (id){ TM['id:'+it.id] = id; saveTM(); return id }
  }
  return null;
}
/* Wo läuft der Film? Ohne Schlüssel direkt bei JustWatch (Deutschland), mit Links in die Apps.
   Dazu die komplette Besetzung mit Rollen. */
const JWAPI = 'https://apis.justwatch.com/graphql';
const JWQ = `query($c:Country!,$l:Language!,$q:String!){popularTitles(country:$c,first:6,filter:{searchQuery:$q}){edges{node{objectType content(country:$c,language:$l){title originalTitle originalReleaseYear originalReleaseDate externalIds{wikidataId imdbId} scoring{imdbScore} posterUrl credits(role:ACTOR){name characterName}} offers(country:$c,platform:WEB){monetizationType presentationType standardWebURL package{clearName technicalName icon(profile:S100)}}}}}}`;
const JWMEM = new Map(), JWRUN = new Map();
let JW_OFF = false;   // JustWatch nimmt von dieser Adresse keine Anfragen an → nicht ständig neu versuchen
async function jwFetch(body){
  if (JW_OFF) throw new Error('jw off');
  try{
    const r = await fetch(JWAPI, {method:'POST', headers:{'content-type':'application/json'}, body});
    if (!r.ok) throw new Error('jw ' + r.status);
    return await r.json();
  }catch(e){ if (e instanceof TypeError && navigator.onLine !== false) JW_OFF = true; throw e }
}
function jwInfo(it, full){
  const key = 'jw:' + it.id, c = TM[key];
  if (JWMEM.has(it.id)) return Promise.resolve(JWMEM.get(it.id));
  if (!full && c && (c.none || 'im' in c) && (c.none || c.kino || !isNew(it)) && Date.now() - c.at < 2 * 864e5) return Promise.resolve(c.none ? null : c);
  if (JWRUN.has(it.id)) return JWRUN.get(it.id);
  const p = (async () => {
    const qid = it.id.startsWith('wd:') ? it.id.slice(3) : null;
    const pick = edges => jwPick(it, edges);
    let node = null;
    for (const q of [...new Set([it.t, it.o].filter(Boolean))]){
      const j = await jwFetch(JSON.stringify({query:JWQ, variables:{c:'DE', l:'de', q}}));
      node = pick(j?.data?.popularTitles?.edges || []);
      if (node) break;
    }
    if (!node){ TM[key] = {at:Date.now(), none:1}; saveTM(); return null }
    const pu = jwImg(node.content?.posterUrl);
    if (pu && !it.poster && !isHQ(PC[it.id])){ PC[it.id] = pu; savePC() }
    const T = {FLATRATE:'abo', FREE:'gratis', ADS:'gratis', RENT:'leihen', BUY:'kaufen'};
    const seen = new Set(), provs = [], kino = [];
    for (const o of node.offers || []){
      const t = T[o.monetizationType], pk = o.package || {};
      if (o.monetizationType === 'CINEMA' && pk.clearName && !kino.some(k => k.n === pk.clearName.replace(/ DE$/, ''))) kino.push({n:pk.clearName.replace(/ DE$/, ''), url:o.standardWebURL, logo:pk.icon ? 'https://images.justwatch.com' + pk.icon.replace('{format}', 'webp') : null});
      if (!t || /DVD|BLURAY/.test(o.presentationType || '') || /with Ads|justwatch/i.test(pk.clearName + pk.technicalName)) continue;
      const id = t + ':' + pk.technicalName; if (seen.has(id)) continue; seen.add(id);
      provs.push({n:pk.clearName, t, url:o.standardWebURL, logo:pk.icon ? 'https://images.justwatch.com' + pk.icon.replace('{format}', 'webp') : null, ch:/Amazon Channel/i.test(pk.clearName)});
    }
    // Amazon-Kanäle nur, wenn es den Film sonst nirgends im Abo gibt (sonst wird es unübersichtlich)
    const main = provs.filter(p => !p.ch);
    const pr = provs.filter(p => !p.ch || !main.some(m => m.t === p.t));
    const cast = [];
    for (const x of node.content?.credits || []){        // gleiche Person mit 2 Rollen nur einmal
      const p = cast.find(c => c.n === x.name);
      if (p){ if (x.characterName && !p.r.includes(x.characterName)) p.r += (p.r ? ' / ' : '') + x.characterName }
      else cast.push({n:x.name, r:x.characterName || ''});
    }
    // Serien: JustWatch kennt nur die Hauptrollen → restliche Besetzung von Wikidata ergänzen
    const wq = node.content?.externalIds?.wikidataId || qid;
    if (cast.length < 25 && wq) try{
      const st = await (await fetch(`${WD}/w/rest.php/wikibase/v1/entities/items/${wq}/statements?property=P161`)).json();
      const ids = [...new Set((st.P161 || []).map(x => x.value?.content).filter(Boolean))].slice(0, 150);
      const have = new Set(cast.map(x => norm(x.n)));
      for (let i = 0; i < ids.length; i += 50){
        const l = await (await fetch(`${WD}/w/api.php?action=wbgetentities&ids=${ids.slice(i, i + 50).join('|')}&props=labels&languages=de|en&format=json&origin=*`)).json();
        for (const id of ids.slice(i, i + 50)){ const nm = l.entities?.[id]?.labels?.de?.value || l.entities?.[id]?.labels?.en?.value; if (nm && !have.has(norm(nm))){ have.add(norm(nm)); cast.push({n:nm, r:''}) } }
      }
    }catch{}
    const d = {at:Date.now(), provs:pr, cast, castN:cast.length, kino, im:node.content?.scoring?.imdbScore || null, imdb:node.content?.externalIds?.imdbId || null, soon:(node.content?.originalReleaseDate || '') > new Date().toISOString().slice(0, 10)};
    JWMEM.set(it.id, d);
    TM[key] = {...d, cast:cast.slice(0, 20)}; saveTM();
    return d;
  })().finally(() => JWRUN.delete(it.id));
  JWRUN.set(it.id, p);
  return p;
}
/* JustWatch nennt mehr Leute, aber ohne Foto → die Fotos von TMDB dazunehmen */
const castPics = (l, pics) => { const m = new Map((pics || []).filter(p => p.img).map(p => [norm(p.n), p.img])); return m.size ? l.map(p => p.img || !m.has(norm(p.n)) ? p : {...p, img:m.get(norm(p.n))}) : l };
function mergeDet(d, j){
  const out = Object.assign({}, d || {});
  if (j && !j.none){
    out.provs = j.provs; out.castN = j.castN; out.kino = j.kino; out.soon = j.soon; out.im = j.im; out.imdb ||= j.imdb;
    if (j.cast.length >= (out.castFull?.length || 0)) out.castFull = castPics(j.cast, out.castFull);
  }
  return out;
}
/* ---- IMDb-Note ----
   JustWatch liefert sie gleich mit. Wo JustWatch keine Anfragen annimmt (Live-App), fragt die App OMDb, sobald in config.js ein OMDB_KEY steht.
   Nur für das offene Film-Fenster und die nächsten Karten bei „Für dich“; 30 Tage gemerkt (keine Note: 3 Tage), damit das Tageslimit reicht */
const OMDB = String(window.OMDB_KEY || '').trim();
const imKnown = (it, d) => { const c = TM['im:' + it.id]; return d?.im || (c && Date.now() - c.at < (c.im ? 30 : 3) * 864e5 ? c.im : undefined) };
async function imdbNote(it, d){
  const k = imKnown(it, d); if (k !== undefined) return k;
  if (!OMDB || !/^tt\d+$/.test(d?.imdb || '')) return null;
  const j = await (await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(OMDB)}&i=${d.imdb}`)).json();
  if (j.Response !== 'True' && !/not found|incorrect imdb/i.test(j.Error || '')) return null;      // Schlüssel falsch oder Tageslimit → nicht merken
  const im = parseFloat(j.imdbRating) || null;
  TM['im:' + it.id] = {at:Date.now(), im}; saveTM(); return im;
}
const imHTML = v => v ? `<span class="imdb" role="img" aria-label="IMDb ${v.toFixed(1).replace('.', ',')} von 10"><b>IMDb</b>${v.toFixed(1).replace('.', ',')}</span>` : '';
/* Was wir über den Film schon gespeichert haben (sofort, ohne Netz) – nur, wenn die ganze Besetzung dabei ist */
function detailsKnown(it){
  const d = mergeDet(S.key ? TM['d:' + it.id] : TM['w2:' + it.id], JWMEM.get(it.id) || TM['jw:' + it.id]);
  return d.castFull?.length ? d : null;
}
/* Details: Schauspieler, Anbieter (DE), Reihe */
async function details(it){
  const [d, j] = await Promise.all([detailsBase(it).catch(() => null), jwInfo(it).catch(() => undefined)]);
  if (j === undefined) return d;                      // JustWatch nicht erreichbar → wie bisher
  const out = mergeDet(d, j);
  if (j){
    if (!it.a?.length && j.cast.length){ it.a = j.cast.slice(0, 3).map(x => x.n); if (S.items[it.id]){ S.items[it.id].a = it.a; saveCalm() } }
  }
  return out;
}
/* Kinodaten aus TMDB für Deutschland: s = alle Kinostarts (Art 2 und 3, auch Wiederaufführungen), h = ab wann es ihn für zu Hause gibt (digital, Disc, TV) */
function kinoDaten(j){
  const l = (j.release_dates?.results || []).find(x => x.iso_3166_1 === 'DE')?.release_dates || [], day = t => l.filter(x => t.includes(x.type)).map(x => x.release_date.slice(0, 10)).sort();
  const s = [...new Set(day([2, 3]))]; return {s, h:day([4, 5, 6]).find(d => d > (s[0] || '')) || null};
}
/* TMDB nimmt oft eine kleine Vorlage (500–1300 px) und rechnet sie hoch → matschig. Dann das beliebteste deutsche Plakat, das wirklich groß ist;
   gibt es keins, das aus der Originalsprache (lang) oder auf Englisch, zur Not das größte, das da ist */
function sharpPoster(path, l, lang){
  const own = (l || []).find(p => p.file_path === path); if (!l?.length || own?.width >= 1400) return path;
  const ok = l.filter(p => p.width / p.height > .64 && p.width / p.height < .72), best = is => ok.filter(p => p.width >= 1400 && p.iso_639_1 === is).sort((a, b) => b.vote_count - a.vote_count || b.vote_average - a.vote_average || b.width - a.width)[0];
  const de = best('de'); if (de) return de.file_path;
  if (own?.width >= 1000) return path;
  const o = best(lang) || best('en'); if (o) return o.file_path;
  const big = ok.filter(p => p.iso_639_1).sort((a, b) => b.width - a.width)[0];
  return big && big.width > (own?.width || 0) * 1.2 ? big.file_path : path;
}
/* Fürs Film-Fenster ein anderes Plakat als in der Liste: am liebsten ohne Schrift (der Titel steht ja schon groß da), sonst ein anderes deutsches, sonst bleibt es beim normalen */
function altPoster(l, not){
  const ok = (l || []).filter(p => (!p.iso_639_1 || p.iso_639_1 === 'de') && !not.includes(p.file_path) && p.width >= 1280 && p.width / p.height > .64 && p.width / p.height < .72)
    .sort((a, b) => (a.iso_639_1 === 'de') - (b.iso_639_1 === 'de') || b.vote_count - a.vote_count || b.vote_average - a.vote_average || b.width - a.width)[0];
  return ok ? 'https://image.tmdb.org/t/p/w500' + ok.file_path : null;
}
const altOf = it => TM['d:' + it.id]?.alt || null, heroRaw = it => altOf(it) || posterKnown(it);
/* Das andere Plakat nur, wenn es beim Öffnen schon fertig ist (heroAlt). Sonst das normale: Das hat denselben Ausschnitt wie die Kachel, es springt also nichts */
let heroAlt = false;
const heroSlot = it => { const u = heroAlt && altOf(it); return u ? `<img class="poster ld" src="${esc(smallImg(u, 'xl'))}" alt="" referrerpolicy="no-referrer" draggable="false" onload="this.classList.add('ok')" onerror="this.onerror=null;this.src='${esc(smallImg(posterKnown(it), 'xl') || '')}'">` : posterSlot(it, 'poster', 'xl') };
function usePoster(it, u){
  if (it.poster) it.poster = u;
  if (S.items[it.id]?.poster){ S.items[it.id].poster = u; saveCalm() }
  if (PC[it.id] !== undefined || !it.poster){ PC[it.id] = u; savePC() }
}
/* Steht schon ein kleineres Plakat da und es gibt jetzt ein schärferes → erst ganz laden, dann tauschen */
function freshPoster(root, it, size){
  const img = root?.querySelector('.pwrap img, .dhimg img'), raw = posterKnown(it); if (!img || !isHQ(raw)) return;
  const u = smallImg(raw, size); if (img.src === u || img.dataset.neu === u) return;
  img.dataset.neu = u;
  const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = u;
  pre.decode().then(() => { if (img.isConnected){ img.src = u; setBg(img, u, true) } }).catch(() => {});
}
/* Staffeln einer Serie. TMDB fasst manche zusammen (Lupin „Teil 1 + 2“, Haus des Geldes) – gibt es dort eine Liste der einzelnen Teile, die alle Folgen abdeckt, gilt die.
   n = Schlüssel der Bewertung (Teile: p1, p2 …), os = Staffel bei TMDB, in der der Teil steckt */
async function seasonsOf(j, today){
  const all = (j.seasons || []).filter(x => x.season_number > 0 && x.episode_count > 0), sum = all.reduce((n, x) => n + x.episode_count, 0);
  const base = all.filter(x => x.air_date && x.air_date <= today).map(x => ({n:x.season_number, t:x.name, y:+x.air_date.slice(0, 4), e:x.episode_count}));
  const G = (j.episode_groups?.results || []).find(g => /^((original|netflix) )?parts$/i.test(g.name.trim()) && g.group_count > all.length && g.episode_count === sum);
  if (!G) return base;
  try{
    const l = (await tmdb('/tv/episode_group/' + G.id)).groups.filter(g => g.episodes?.length && g.episodes.every(e => e.season_number > 0)).sort((a, b) => a.order - b.order);
    if (l.length <= all.length || l.reduce((n, g) => n + g.episodes.length, 0) !== sum) return base;
    return l.map((g, i) => ({n:'p' + (i + 1), t:'Teil ' + (i + 1), y:+(g.episodes[0].air_date || '').slice(0, 4), e:g.episodes.length, os:g.episodes[0].season_number, d:g.episodes[0].air_date})).filter(x => x.d && x.d <= today);
  }catch{ return base }
}
/* War die zusammengefasste Staffel schon bewertet, gilt das für ihre Teile */
function snSplit(it, seas){
  const l = S.sn?.[it.id]; if (!l || !seas?.some(x => x.os)) return;
  const old = Object.keys(l).filter(k => /^\d+$/.test(k) && l[k][0]); if (!old.length) return;
  for (const x of seas) if (!l[x.n] && l[x.os]?.[0]) l[x.n] = [...l[x.os]];
  old.forEach(k => l[k] = [0, Date.now()]); save();
}
/* TMDB hat keine deutsche Beschreibung → Handlung aus der deutschen Wikipedia, sonst die englische von TMDB */
async function plotElse(it, j, id){
  const qid = j.external_ids?.wikidata_id || (it.id.startsWith('wd:') ? it.id.slice(3) : '');
  if (qid) try{
    const l = (await (await fetch(`${WD}/w/api.php?action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=dewiki&format=json&origin=*`)).json()).entities?.[qid]?.sitelinks?.dewiki?.title;
    if (l){
      const p = await wikiPlot('de', l).catch(() => ''); if (p) return p;
      const i = introPlot((await (await fetch('https://de.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(l.replace(/ /g, '_')))).json()).extract); if (i.length > 60) return i;
    }
  }catch{}
  try{ return (await tmdb(`/${it.k === 'tv' ? 'tv' : 'movie'}/${id}`, {language:'en-US'})).overview || '' }catch{ return '' }
}
/* Gibt es nirgends eine Beschreibung, steht wenigstens das da, was wir wissen. Nur zum Anzeigen, wird nicht gespeichert */
function plotOf(it){
  if (it.p) return it.p;
  const a = (it.a || []).slice(0, 3), g = (it.g || []).slice(0, 2);
  return `${it.k === 'tv' ? 'Serie' : 'Film'}${it.y ? ' aus dem Jahr ' + it.y : ''}${g.length ? ' (' + g.join(', ') + ')' : ''}${a.length ? ' mit ' + (a.length > 1 ? a.slice(0, -1).join(', ') + ' und ' + a.at(-1) : a[0]) : ''}.`;
}
async function detailsBase(it){
  if (!S.key) return wdEnrich(it);
  const key = 'd:'+it.id;
  if (TM[key] && TM[key].v === 12 && Date.now() - TM[key].at < 864e5) return TM[key];
  const id = await tmdbId(it); if (!id) return wdEnrich(it);
  const j = await tmdb(`/${it.k==='tv'?'tv':'movie'}/${id}`, {append_to_response:'credits,watch/providers,images' + (it.k === 'tv' ? ',external_ids,episode_groups' : ',external_ids,release_dates'), include_image_language:'de,en,null'});
  const pr = j['watch/providers']?.results?.DE || {};
  const IMG = 'https://image.tmdb.org/t/p/';
  const pv = (list, t) => (list||[]).map(p => ({n:p.provider_name, logo:p.logo_path ? IMG+'w92'+p.logo_path : null, t, url:null}));
  const provs = [...pv(pr.flatrate,'abo'), ...pv(pr.free,'gratis'), ...pv(pr.ads,'gratis'), ...pv(pr.rent,'leihen'), ...pv(pr.buy,'kaufen')]
    .filter((p, i, a) => a.findIndex(x => x.n === p.n) === i);
  let pp = sharpPoster(j.poster_path, j.images?.posters, j.original_language);
  const own = j.images?.posters?.find(p => p.file_path === pp);
  if (!(own?.width >= 1000) && j.original_language && !['de', 'en'].includes(j.original_language)) try{      // nur kleine da → auch in der Originalsprache schauen
    const l = (await tmdb(`/${it.k==='tv'?'tv':'movie'}/${id}/images`, {include_image_language:j.original_language})).posters || [];
    pp = sharpPoster(pp, [...(j.images?.posters || []), ...l], j.original_language);
  }catch{}
  const today = new Date().toISOString().slice(0, 10);
  const d = {v:12, alt:altPoster(j.images?.posters, [pp, j.poster_path]), at:Date.now(), kn:it.k === 'tv' ? null : kinoDaten(j), imdb:j.imdb_id || j.external_ids?.imdb_id || null,
    seas:it.k === 'tv' ? await seasonsOf(j, today) : [],
    castFull:(j.credits?.cast||[]).slice(0,40).map(c => ({n:c.name, r:c.character, img:c.profile_path ? IMG+'w185'+c.profile_path : null})),
    provs, link: pr.link || null,
    prov:[...new Set((pr.flatrate||[]).concat(pr.free||[], pr.ads||[]).map(p=>p.provider_name))],
    plot:j.overview || (it.p ? '' : await plotElse(it, j, id)), coll:j.belongs_to_collection ? {id:j.belongs_to_collection.id, name:j.belongs_to_collection.name} : null,
    poster:pp ? 'https://image.tmdb.org/t/p/w500'+pp : null};
  if (pp && posterKnown(it) !== d.poster) usePoster(it, d.poster);
  TM[key] = d; saveTM();
  if (!it.a?.length && d.castFull.length) it.a = d.castFull.slice(0, 3).map(c => c.n);
  if (d.plot && (!it.p || (!CAT.has(it.id) && (it.pv || 0) < 2))){ it.p = d.plot; it.pv = 2 }
  if (S.items[it.id]) { S.items[it.id].a = it.a; S.items[it.id].p = it.p; S.items[it.id].pv = it.pv; saveCalm(); }
  return d;
}
const provId = name => PROVIDER_MATCH.find(([re]) => re.test(name))?.[1];
/* Link zum Anbieter, wenn wir nur den Namen kennen (TMDB): direkt in dessen Suche, sonst JustWatch */
const jwSearch = it => 'https://www.justwatch.com/de/Suche?q=' + encodeURIComponent(it.t);
/* Pro Anbieter: Suche auf der Website (nur geprüfte Adressen; home = hat keine verlinkbare Suche) und die Android-App */
const APPS = {
  netflix:{q:'https://www.netflix.com/search?q=', app:'com.netflix.mediaclient'},
  prime:{q:'https://www.primevideo.com/search?phrase=', app:'com.amazon.avod.thirdpartyclient'},
  disney:{home:'https://www.disneyplus.com/de-de', app:'com.disney.disneyplus'},
  apple:{q:'https://tv.apple.com/de/search?term=', app:'com.apple.atve.androidtv.appletv'},
  wow:{home:'https://www.wowtv.de/', app:'de.sky.online'},
  paramount:{home:'https://www.paramountplus.com/de/', app:'com.cbs.ca'},
  rtl:{q:'https://plus.rtl.de/suche?term=', app:'de.rtli.tvnow'},
  joyn:{q:'https://www.joyn.de/suche?q=', app:'de.prosiebensat1digital.seventv'},
  magenta:{home:'https://web.magentatv.de/'},
  crunchy:{q:'https://www.crunchyroll.com/de/search?q=', app:'com.crunchyroll.crunchyroid'},
  mubi:{q:'https://mubi.com/de/search/films?query=', app:'com.mubi'},
  ard:{q:'https://www.ardmediathek.de/suche/', app:'de.swr.avp.ard'},
  zdf:{q:'https://www.zdf.de/suche?q='},
  hbo:{home:'https://www.hbomax.com/', app:'com.wbd.stream'},
  youtube:{q:'https://www.youtube.com/results?search_query=', app:'com.google.android.youtube'}
};
/* Kanäle (z. B. „Paramount+ Amazon Channel“) laufen in der App des Verkäufers, nicht beim Sender selbst */
const appKey = n => /apple tv/i.test(n) && !/amazon/i.test(n) ? 'apple' : /amazon|prime video/i.test(n) ? 'prime' : /hbo/i.test(n) ? 'hbo' : /youtube/i.test(n) ? 'youtube'
  : /^ard/i.test(n) ? 'ard' : /^zdf/i.test(n) ? 'zdf' : /arte|wow presents/i.test(n) ? null : provId(n);
const UA = navigator.userAgent, ANDROID = /Android/i.test(UA), IOS = /iPhone|iPad|iPod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
/* Direkt zum Titel statt in die Suche: Kennungen bei Netflix, Apple TV und Crunchyroll stehen in Wikidata */
const XRUN = new Map();
function titleIds(it){
  const key = 'x:' + it.id, c = TM[key];
  if (c && Date.now() - c.at < 30 * 864e5) return Promise.resolve(c);
  if (XRUN.has(it.id)) return XRUN.get(it.id);
  const p = (async () => {
    const no = tmdbNo(it) || (S.key && !it.id.startsWith('wd:') ? await tmdbId(it) : null);
    const who = /^wd:Q\d+$/.test(it.id) ? `VALUES ?i { ${it.id} }` : no ? `?i wdt:${it.k === 'tv' ? 'P4983' : 'P4947'} "${+no}".` : null;
    if (!who) return null;
    const rows = await sparql(`SELECT ?p ?v WHERE { ${who} VALUES ?p { wdt:P1874 wdt:P9586 wdt:P9751 wdt:P11330 } ?i ?p ?v }`), o = {at:Date.now()};
    for (const b of rows) o[({P1874:'netflix', P9586:'apple', P9751:'apple', P11330:'crunchy'})[b.p.value.split('/').pop()]] ??= b.v.value;
    TM[key] = o; saveTM(); return o;
  })().catch(() => null).finally(() => XRUN.delete(it.id));
  XRUN.set(it.id, p); return p;
}
function provUrl(p, it){
  const k = appKey(p.n), A = APPS[k], x = TM['x:' + it.id];
  if (p.url){                                             // JustWatch kennt die genaue Seite
    const g = k === 'prime' && (ANDROID || IOS) && p.url.match(/[?&]gti=([\w.-]+)/);
    return g ? 'https://app.primevideo.com/detail?gti=' + g[1] : p.url;
  }
  if (k === 'netflix' && x?.netflix) return 'https://www.netflix.com/title/' + encodeURIComponent(x.netflix);
  if (k === 'apple' && x?.apple) return `https://tv.apple.com/de/${it.k === 'tv' ? 'show' : 'movie'}/${encodeURIComponent(x.apple)}`;
  if (k === 'crunchy' && x?.crunchy) return 'https://www.crunchyroll.com/de/series/' + encodeURIComponent(x.crunchy);
  return A?.q ? A.q + encodeURIComponent(it.t) : A?.home || jwSearch(it);
}
const provA = (p, it) => `href="${esc(provUrl(p, it))}" target="_blank" rel="noopener" data-pn="${esc(p.n)}" data-pi="${esc(it.id)}" data-pu="${esc(p.url || '')}"`;
/* Android: App öffnen, falls installiert, sonst die Website. iPhone macht das bei normalen Links zum Anbieter selbst. PC: Website in neuem Tab. */
const androidLink = (url, app) => `intent://${url.replace(/^https:\/\//, '')}#Intent;scheme=https;package=${app};S.browser_fallback_url=${encodeURIComponent(url)};end`;
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-pn]'); if (!a || a.closest('.plogos')) return;
  const it = item(a.dataset.pi); if (!it) return;
  const k = appKey(a.dataset.pn), A = APPS[k], url = provUrl({n:a.dataset.pn, url:a.dataset.pu || null}, it);
  a.href = url;                                           // die genaue Adresse kam evtl. erst nach dem Zeichnen
  if (A?.home === url) toast(`Dort nach „${it.t}“ suchen`);
  if (ANDROID && A?.app){ e.preventDefault(); location.href = androidLink(url, A.app) }
});
/* Keine Anbieter-Daten (z. B. am Handy ohne TMDB-Schlüssel) → wenigstens direkt bei JustWatch nachsehen */
const provFallback = it => `<a class="pl jwgo" href="${esc(jwSearch(it))}" target="_blank" rel="noopener"><em>Wo läuft „${esc(it.t)}“? Bei JustWatch ansehen</em><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a>`;
/* Im Film: höchstens vier Kästen. Zuerst die eigenen Abos, dann andere Abos und Gratis, erst danach Leihen und Kaufen; jeder Dienst nur einmal mit seinem besten Angebot */
function provHTML(d, it){
  if (!d?.provs) return '';
  const ord = {abo:0, gratis:0, leihen:1, kaufen:2}, mine = p => p.t === 'abo' && S.profile.subs.includes(provId(p.n)), name = n => n.replace(/ (Amazon Channel|Apple TV Channel|Standard with Ads|with Ads|Kids)$/i, '').replace(/^(Amazon) Video$|^(Apple TV) Store$/, '$1$2'), seen = new Set();
  const l = [...d.provs].sort((a, b) => mine(b) - mine(a) || ord[a.t] - ord[b.t]).filter(p => { const k = provId(p.n) || name(p.n); if (seen.has(k)) return false; seen.add(k); return true }).slice(0, 4);
  return l.length ? `<div class="sbx">${l.map(p => `<a ${provA(p, it)} class="${mine(p) ? 'mine' : ''}" title="${esc(p.n)} öffnen">${p.logo ? `<img src="${esc(p.logo)}" alt="">` : ''}<span><b>${esc(name(p.n))}</b><small>${mine(p) ? 'In deinem Abo' : PTYPE[p.t]}</small></span></a>`).join('')}</div>` : '<p class="pnone">Gerade bei keinem Streaming-Dienst in Deutschland.</p>';
}
/* Für dich: eine Reihe antippbarer Anbieter (Abo zuerst, sonst Leihen/Kaufen) */
const provRow = (d, it) => {
  const P = d?.provs; if (!P) return it ? `<div class="prow2"><a href="${esc(jwSearch(it))}" target="_blank" rel="noopener" class="jwgo"><span>Wo läuft's?</span></a></div>` : '';
  const mine = p => S.profile.subs.includes(provId(p.n));
  let l = P.filter(p => p.t === 'abo' || p.t === 'gratis'), lab = '';
  if (!l.length){ l = P.filter(p => p.t === 'leihen'); lab = 'Leihen' }
  if (!l.length){ l = P.filter(p => p.t === 'kaufen'); lab = 'Kaufen' }
  if (!l.length) return '<div class="prow2"><small>Gerade nirgends zu streamen</small></div>';
  l = [...l].sort((a,b) => mine(b) - mine(a)).slice(0, 5);
  return `<div class="prow2">${lab ? `<small>${lab}</small>` : ''}${l.map(p => `<a href="${esc(p.url || '#')}" target="_blank" rel="noopener" class="${mine(p)?'mine':''}" title="${esc(p.n)}">${p.logo ? `<img src="${esc(p.logo)}" alt="">` : ''}<span>${esc(p.n.replace(/ Amazon Channel$/, ''))}</span></a>`).join('')}</div>`;
};
/* kleine Logo-Reihe auf den Swipe-Karten: nur Abo/Gratis, eigene Abos zuerst */
/* Nur Logos direkt neben dem Titel: Abo/Gratis, sonst Leihen/Kaufen (mit €). Eigene Abos zuerst, gleiche Anbieter nur einmal. */
/* Läuft gerade im Kino (JustWatch nennt die Kinos mit Tickets): kleine Eintrittskarte. Gibt es den Titel sonst nirgends, wird sein Name dafür größer (noProv) */
const TICKET = '<svg viewBox="0 0 24 24"><path d="M4 6h16a1 1 0 0 1 1 1v3a2 2 0 0 0 0 4v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a2 2 0 0 0 0-4V7a1 1 0 0 1 1-1z"/><path d="M14.5 7v2M14.5 11v2M14.5 15v2"/></svg>';
const noProv = d => !!d?.provs && !d.provs.some(p => p.logo);
/* Läuft der Film gerade im Kino? Wird bei jedem Anzeigen neu nach dem heutigen Datum entschieden, das Schild kommt und geht also von selbst:
   vor dem Start „Ab 15. Januar im Kino“, ab dem Start „Jetzt im Kino“, danach weg, sobald es ihn für zu Hause gibt (digital, Abo, Leihen, Kaufen), spätestens nach 10 Wochen.
   Nennt JustWatch die Kinos, zählt das nur innerhalb dieser Zeit: Einzelne Sondervorstellungen alter Filme (Alles steht Kopf 2 bei einer Kette) sind kein Kinostart. Kommt ein alter Film offiziell nochmal: zwei Wochen „Wieder im Kino“ */
const KT = {run:70, home:14, again:14, soon:120};
function kinoStand(d, now = Date.now()){
  const k = d?.kn; if (!k?.s?.length) return null;
  const at = x => new Date(x + 'T00:00').getTime(), age = x => (now - at(x)) / 864e5, past = k.s.filter(x => age(x) >= 0), next = k.s.find(x => age(x) < 0);
  if (!past.length) return age(next) > -KT.soon ? {w:`Ab ${new Date(at(next)).toLocaleDateString('de-DE', {day:'numeric', month:'long'})} im Kino`, on:false} : null;
  const first = past[0], last = past.at(-1), days = age(last), new1 = at(last) - at(first) < 90 * 864e5;      // new1 = noch der erste Lauf (Vorpremieren zählen dazu)
  if (!new1) return days <= KT.again ? {w:'Wieder im Kino', on:true} : null;
  const d1 = age(first), home = (k.h && age(k.h) >= 0) || d.provs?.some(p => p.t === 'abo' || p.t === 'gratis') || (d1 > KT.home && d.provs?.some(p => p.t === 'leihen' || p.t === 'kaufen'));
  if (home || d1 > KT.run || (d.kino && !d.kino.length && d1 > KT.home)) return null;                          // JustWatch kennt kein Kino mehr → raus
  return {w:'Jetzt im Kino', on:true};
}
const kinoWort = d => kinoStand(d)?.w || '', kinoOn = d => !!kinoStand(d)?.on;
const kinoChip = d => { const w = kinoWort(d); return w ? `<a class="kino" data-prov title="Kino">${TICKET}${w}</a>` : '' };
const kinoList = (d, it) => !kinoOn(d) ? [] : d.kino?.length ? d.kino : [{n:'Kinos & Zeiten suchen', url:'https://www.google.com/search?q=' + encodeURIComponent(it.t + ' Kino')}];
/* noprov = keine leere Zeile unter dem Titel. imkino = läuft gerade im Kino, nur dann ist der Titel größer */
function fitTitle(card, d){
  const t = card?.querySelector('.ttl'); if (!t) return;
  const big = kinoOn(d); card.classList.toggle('noprov', noProv(d) && !kinoWort(d)); card.classList.toggle('imkino', big); t.style.fontSize = '';
  fitMeta(card);
  if (!big || !t.clientWidth) return;
  const base = parseFloat(getComputedStyle(t).fontSize);
  for (const n of [9, 5, 0]){ t.style.fontSize = base + n + 'px'; if (t.scrollHeight <= t.clientHeight + 3 && t.scrollWidth <= t.clientWidth + 1) break }      // passt der Name nicht in zwei Zeilen, wieder kleiner
}
/* Jahr und Genres stehen immer in genau einer Reihe: wird es eng, werden die Schildchen etwas schmaler, dann fällt das letzte Genre weg (nie abgeschnitten) */
function fitMeta(card){
  const m = card.querySelector('.meta'); if (!m || !m.clientWidth) return;
  const g = [...m.querySelectorAll('.gt')], over = () => m.scrollWidth > m.clientWidth + 1;
  const h = [...m.querySelectorAll('.tag.fr,.tag.hot,.tag.neu')];
  m.classList.remove('eng'); [...g, ...h].forEach(x => { x.hidden = false });
  if (over()) m.classList.add('eng');
  while (g.length && over()) g.pop().hidden = true;
  if (m.querySelector('.fyr')) while (h.length && over()) h.shift().hidden = true;      // bewertet: Popcorns, Jahr und IMDb gehen vor
}
const cachedDet = it => { const j = JWMEM.get(it.id) || TM['jw:' + it.id], d = TM['d:' + it.id]; return j && !j.none ? {...j, kn:d?.kn} : d || null };
function provLogos(d, it){
  if (!d) return '';
  const P = d.provs;
  if (!P) return `<a class="plg jwq" href="${esc(jwSearch(it))}" target="_blank" rel="noopener" title="Wo läuft das? (JustWatch)" data-prov><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg></a>`;
  const mine = p => S.profile.subs.includes(provId(p.n));
  let l = P.filter(p => p.t === 'abo' || p.t === 'gratis'), paid = false;
  if (!l.length){ l = P.filter(p => p.t === 'leihen'); paid = true }
  if (!l.length) l = P.filter(p => p.t === 'kaufen');
  const seen = new Set();
  l = [...l].filter(p => p.logo).sort((a,b) => mine(b) - mine(a)).filter(p => { const k = provId(p.n) || p.n.replace(/ (Kids|Amazon Channel|Standard with Ads)$/i, ''); if (seen.has(k)) return false; seen.add(k); return true }).slice(0, 3);
  return l.map(p => `<a class="plg ${mine(p) ? 'mine' : ''} ${paid ? 'paid' : ''}" ${provA(p, it)} title="${esc(p.n)}${paid ? ' (leihen/kaufen)' : ''}" data-prov><img src="${esc(p.logo)}" alt="${esc(p.n)}"></a>`).join('') + kinoChip(d);
}
const PTYPE = {abo:'Im Abo', gratis:'Gratis', leihen:'Leihen', kaufen:'Kaufen'};
document.addEventListener('click', e => {
  const a = e.target.closest('.plogos [data-prov]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  const it = item(a.closest('[data-id]')?.dataset.id); if (it) provSheet(it, a.title);
}, true);
function provSheet(it, pick){
  const d = cachedDet(it), P = d?.provs || [], mine = p => S.profile.subs.includes(provId(p.n));
  const ord = {gratis:0, abo:1, leihen:2, kaufen:3}, by = new Map();
  // pro Anbieter eine Zeile, bestes Angebot zuerst
  for (const p of P.filter(p => p.logo).sort((a,b) => ord[a.t] - ord[b.t])){
    const k = provId(p.n) || p.n.replace(/ (Store|Kids|Amazon Channel|Standard with Ads)$/i, '');
    const g = by.get(k); if (g){ if (!g.ts.includes(p.t)) g.ts.push(p.t) } else by.set(k, {...p, ts:[p.t]});
  }
  const all = [...by.values()], my = all.filter(mine), rest = all.filter(p => !mine(p)).slice(0, 6);
  // Was heißt das für dich? Gratis / ohne Aufpreis / kostet extra
  const cost = p => {
    if (p.ts.includes('gratis')) return ['free', 'Gratis'];
    if (p.ts.includes('abo')) return mine(p) ? ['free', 'Ohne Aufpreis'] : ['sub', 'Abo nötig'];
    return ['pay', p.ts.map(t => ({leihen:'Leihen', kaufen:'Kaufen'})[t]).join(' oder ')];
  };
  const row = p => { const [c, l] = cost(p); return `<a class="pvr ${mine(p) ? 'my' : ''} ${pick && pick.startsWith(p.n) ? 'pk' : ''}" ${provA(p, it)} data-go><img src="${esc(p.logo)}" alt=""><span class="pvt"><b>${esc(p.n)}</b><i class="pc ${c}">${l}</i></span><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></a>` };
  titleIds(it);                                            // genaue Titel-Seiten schon mal holen, bis getippt wird
  const ki = kinoList(d, it);
  const kiRow = k => `<a class="pvr" href="${esc(k.url || jwSearch(it))}" target="_blank" rel="noopener" data-go>${k.logo ? `<img src="${esc(k.logo)}" alt="">` : ''}<span class="pvt"><b>${esc(k.n)}</b>${k.logo ? '<i class="pc sub">Tickets</i>' : ''}</span><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></a>`;
  openFloat({title:`Wo läuft „${it.t}“?`, search:false, render: () =>
    (ki.length ? `<h5 class="gsec">${kinoWort(d)}</h5><div class="pvl">${ki.map(kiRow).join('')}</div>` : '')
    + (my.length ? `<h5 class="gsec">Deine Dienste</h5><div class="pvl myl">${my.map(row).join('')}</div>` : '')
    + (rest.length ? `<h5 class="gsec">${my.length ? 'Woanders' : 'Hier läuft’s'}</h5><div class="pvl">${rest.map(row).join('')}</div>` : '')
    + (!all.length && !ki.length ? '<p class="hint">Gerade keine Anbieter bekannt.</p>' : '')
    + `<a class="pvjw" href="${esc(jwSearch(it))}" target="_blank" rel="noopener" data-go>Alle Anbieter & Preise bei JustWatch<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></a>`
    + (!S.profile.subs.length && all.length ? '<p class="pvtip">Tipp: Im Profil über das Plus neben deinem Bild deine Dienste wählen, dann stehen sie hier oben.</p>' : ''),
    pick(){}});
}
document.addEventListener('click', e => { if (e.target.closest('#flt a[data-go]')) setTimeout(closeFloat, 150) });
const setLogos = (box, d, it) => { if (!box) return; const h = provLogos(d, it); if (box.dataset.h !== h){ box.dataset.h = h; box.innerHTML = h } fitTitle(box.closest('.fyc,.cardx'), d) };
const provMini = d => {
  const l = (d?.provs||[]).filter(p => p.t === 'abo' || p.t === 'gratis').sort((a,b) => S.profile.subs.includes(provId(b.n)) - S.profile.subs.includes(provId(a.n))).slice(0,4);
  return l.map(p => !p.logo ? '' : `${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener" data-prov>` : ''}<img src="${esc(p.logo)}" alt="${esc(p.n)}" title="${esc(p.n)}" class="${S.profile.subs.includes(provId(p.n))?'mine':''}">${p.url ? '</a>' : ''}`).join('');
};
/* Filmreihe aus TMDB – gilt für alle Filme, auch wenn Katalog oder Wikidata schon eine Reihe kennen: Dort fehlen oft die neuesten Teile (Dune 3, Avengers: Doomsday)
   oder jeder Film steht in einer anderen Reihe (Doctor Strange). Nur Teile, die schon draußen sind. Liste 3 Tage gemerkt */
const soonIds = new Set();                                 // gehört zur Reihe, ist aber noch nicht erschienen
async function tmdbCollection(it){
  if (!S.key || it.k !== 'movie') return [];
  const d = await detailsBase(it); if (!d?.coll) return [];
  const key = 'c:' + d.coll.id; let c = TM[key];
  if (!c || Date.now() - c.at > 3 * 864e5){
    c = TM[key] = {at:Date.now(), l:((await tmdb('/collection/' + d.coll.id)).parts || []).filter(p => p.release_date).sort((a, b) => a.release_date.localeCompare(b.release_date))}; saveTM();
  }
  // Teile, die es schon unter anderer Kennung gibt (Katalog, eigene Liste), wiederverwenden – sonst gelten bewertete Filme als „offen“
  const today = new Date().toISOString().slice(0, 10), list = [];
  c.l.forEach((p, i) => { const x = fromTmdb(p, 'movie'), y = x.tmdb === tmdbNo(it) || x.id === it.id ? it : knownTwin(x) || x; if (p.release_date > today) soonIds.add(y.id); else { soonIds.delete(y.id); list.push({it:y, n:i + 1}) } });
  // Reihe aus dem Katalog behalten und dort weiterzählen, sonst die des Films, sonst eine eigene
  const cat = list.filter(p => CAT.has(p.it.id) && p.it.f).pop(), a = cat?.it || it, off = cat?.it.n ? cat.it.n - cat.n : 0, same = list.every(p => !CAT.has(p.it.id) || !p.it.f || p.it.n === p.n + off);
  let last = Math.max(0, ...list.map(p => CAT.has(p.it.id) && p.it.n || 0));
  const f = a.f || 'tmdbc:' + d.coll.id, fname = frName(a) || d.coll.name.replace(/\s*[-–]?\s*(Filmreihe|Collection|Reihe)$/i, '');
  for (const p of list){
    if (CAT.has(p.it.id)) continue;
    const v = {f, n:same ? p.n + off : ++last, fname}; Object.assign(p.it, v); if (S.items[p.it.id]) Object.assign(S.items[p.it.id], v);
    if (!item(p.it.id)) POOL.set(p.it.id, p.it);
  }
  resetFr();
  return list.map(p => p.it);
}
/* Derselbe Film aus einer anderen Quelle? Bewertete zuerst, dann Katalog, dann Rest */
function knownTwin(x){
  const l = twinIdx(x).filter(y => y.id === x.id || sameFilm(x, y));
  return l.find(y => st(y.id)) || l.find(y => CAT.has(y.id)) || l.find(y => liked(y.id)) || l[0] || item(x.id);
}
/* Titel-Verzeichnis über alle Quellen (wird neu gebaut, wenn Titel dazukommen) */
let twM = null, twN = '';
function twinIdx(x){
  const sig = POOL.size + '|' + Object.keys(S.items).length;
  if (!twM || twN !== sig){
    twM = new Map(); twN = sig;
    for (const it of new Set([...CATALOG, ...Object.keys(S.items).map(item), ...POOL.values()])) if (it)
      for (const k of new Set([it.t, it.o].filter(Boolean).map(norm))){ const l = twM.get(k); if (l) l.push(it); else twM.set(k, [it]) }
  }
  return [...new Set([x.t, x.o].filter(Boolean).map(norm).flatMap(k => twM.get(k) || []))];
}
async function loadTrending(){
  if (!S.key) return;
  try{
    const pages = await Promise.all([1,2,3].map(p => tmdb('/trending/all/week', {page:p})));
    pages.flatMap(p => p.results||[]).map(x => fromTmdb(x)).filter(x => x && x.poster && !dupOfCatalog(x)).forEach(x => { if (!item(x.id)) POOL.set(x.id, x) });
    if (cur === 'entdecken' && deckList.length < 3) fillDeck();
  }catch(e){ toast('TMDB nicht erreichbar – prüfe den Schlüssel') }
}

/* ---------- Wikidata (ohne Schlüssel): alle Filme & Serien, Neuheiten, Cast, deutscher Plot ---------- */
const WD = 'https://www.wikidata.org';
const SPARQL = 'https://query.wikidata.org/sparql';
const FILM_CLS = 'wd:Q11424 wd:Q202866 wd:Q29168811';
const TV_CLS = 'wd:Q5398426 wd:Q581714 wd:Q63952888 wd:Q1259759 wd:Q526877';
const GMAP = [[/superhero/,'Superhelden'],[/science fiction|sci-fi|cyberpunk|space/,'Sci-Fi'],[/animat|anime/,'Animation'],[/action|martial arts/,'Action'],
  [/adventure/,'Abenteuer'],[/comedy|sitcom|comedic|parody/,'Komödie'],[/crime|gangster|heist|detective|police|neo-noir|noir/,'Krimi'],[/horror|slasher|zombie|monster/,'Horror'],
  [/thriller|suspense/,'Thriller'],[/fantasy|fairy/,'Fantasy'],[/romance|romantic/,'Romantik'],[/musical|music/,'Musical'],[/family|children|teen/,'Familie'],
  [/mystery/,'Mystery'],[/western/,'Western'],[/\bwar\b/,'Krieg'],[/documentary/,'Doku'],[/drama/,'Drama']];
const mapGenres = ge => [...new Set((ge||[]).flatMap(l => GMAP.filter(([re]) => re.test(l.toLowerCase())).map(x => x[1])))].slice(0, 4);
const catWiki = new Set(CATALOG.filter(c => c.w).map(c => norm(c.w)));
const isCatDup = x => (x.w && catWiki.has(norm(x.w))) || dupOfCatalog(x);
function fromWd(r){
  const x = {id:r.id, k:r.k, t:r.t, o:r.o||r.t, y:r.y, g:mapGenres(r.ge), a:[], p:'', w:r.w, dw:r.dw, pop:r.pop};
  if (r.f){ x.f = r.f; x.fname = r.fname; if (r.n) x.n = r.n }
  return dropFakeSeries(x);
}
function addPool(recs){
  let n = 0;
  for (const r of recs){
    if (!r || !r.t || !r.y) continue;
    const x = fromWd(r);
    if (isCatDup(x) || CAT.has(x.id)) continue;
    const ex = item(x.id);
    if (ex){ if (!ex.f && x.f) Object.assign(ex, {f:x.f, n:x.n, fname:x.fname}); continue }
    POOL.set(x.id, x); n++;
  }
  if (n) { resetFr(); dirty = true }
  return n;
}
async function sparql(q){
  const r = await fetch(SPARQL + '?format=json&query=' + encodeURIComponent(q), {headers:{Accept:'application/sparql-results+json'}});
  if (!r.ok) throw new Error('SPARQL ' + r.status);
  return (await r.json()).results.bindings;
}
/* gleiche Felder wie tools/build_pool.py */
async function wdHydrate(ids){
  if (!ids.length) return [];
  const q = `SELECT ?item (MAX(?sl0) AS ?sl) (SAMPLE(?tl) AS ?t) (SAMPLE(?ol) AS ?o) (SAMPLE(?ml) AS ?m) (MIN(?yr) AS ?y)
   (GROUP_CONCAT(DISTINCT ?gl;separator="|") AS ?g) (SAMPLE(?ew) AS ?en) (SAMPLE(?dw0) AS ?de)
   (SAMPLE(?ser) AS ?s) (SAMPLE(?snl) AS ?sn) (SAMPLE(?snm) AS ?snx) (SAMPLE(?ord) AS ?n) (MAX(?tv0) AS ?tv) WHERE {
   VALUES ?item { ${ids.map(i => 'wd:' + i).join(' ')} }
   ?item wikibase:sitelinks ?sl0.
   OPTIONAL { ?item rdfs:label ?tl FILTER(LANG(?tl)="de") }
   OPTIONAL { ?item rdfs:label ?ol FILTER(LANG(?ol)="en") }
   OPTIONAL { ?item rdfs:label ?ml FILTER(LANG(?ml)="mul") }
   OPTIONAL { ?item wdt:P577|wdt:P580 ?d BIND(YEAR(?d) AS ?yr) }
   OPTIONAL { ?item wdt:P136 ?gn. ?gn rdfs:label ?gl FILTER(LANG(?gl)="en") }
   OPTIONAL { ?ea schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?ew }
   OPTIONAL { ?da schema:about ?item; schema:isPartOf <https://de.wikipedia.org/>; schema:name ?dw0 }
   OPTIONAL { ?item p:P179 ?ss. ?ss ps:P179 ?ser. OPTIONAL { ?ss pq:P1545 ?ord } OPTIONAL { ?ser rdfs:label ?snl FILTER(LANG(?snl)="de") } OPTIONAL { ?ser rdfs:label ?snm FILTER(LANG(?snm)="mul") } }
   BIND(IF(EXISTS { VALUES ?tc { ${TV_CLS} } ?item wdt:P31 ?tc }, 1, 0) AS ?tv0)
  } GROUP BY ?item`;
  const rows = await sparql(q);
  return rows.map(b => {
    const v = Object.fromEntries(Object.entries(b).map(([k,x]) => [k, x.value]));
    const r = {id:'wd:' + v.item.split('/').pop(), k:v.tv === '1' ? 'tv' : 'movie', t:v.t || v.m || v.o, o:v.o || v.m || v.t, y:+v.y || null, pop:+v.sl || 0,
      ge:(v.g||'').split('|').filter(Boolean), w:v.en, dw:v.de};
    if (v.s){ r.f = 'wd:' + v.s.split('/').pop(); r.fname = v.sn || v.snx; const n = parseInt(v.n); if (n > 0 && n < 50) r.n = n }
    return r;
  });
}
/* großer Grundstock (vorab gebaut) */
function loadPool(){
  if (Array.isArray(window.POOL_DATA)) addPool(window.POOL_DATA);
}
/* Neuheiten: einmal am Tag frisch aus Wikidata */
async function loadFresh(force){
  const c = store.get('fs_fresh', null);
  if (c?.items) addPool(c.items);
  if (!force && c && Date.now() - c.at < 864e5) return;
  const d = new Date(Date.now() - 400*864e5).toISOString().slice(0,10);
  const top = (cls, prop, n) => sparql(`SELECT ?item (MAX(?sl0) AS ?sl) WHERE { VALUES ?cls {${cls}} ?item wdt:P31 ?cls; wdt:${prop} ?d; wikibase:sitelinks ?sl0.
    FILTER(?sl0 > 8 && ?d >= "${d}T00:00:00Z"^^xsd:dateTime && ?d <= NOW()) } GROUP BY ?item ORDER BY DESC(?sl) LIMIT ${n}`).then(r => r.map(b => b.item.value.split('/').pop()));
  try{
    const ids = [...new Set([...(await top(FILM_CLS, 'P577', 90)), ...(await top(TV_CLS, 'P580', 50))])];
    const items = [];
    for (let i = 0; i < ids.length; i += 70) items.push(...await wdHydrate(ids.slice(i, i+70)));
    store.set('fs_fresh', {at:Date.now(), items});
    if (addPool(items) && cur === 'entdecken' && deckList.length < 3) fillDeck();
  }catch(e){ /* offline oder Wikidata ausgelastet – nächster Versuch beim nächsten Start */ }
}
/* Hype-Radar: Welche Filme/Serien werden gerade auf Wikipedia (de + en) am meisten aufgerufen?
   Was auf TikTok & Co. viral geht, landet fast immer auch dort. Täglich frisch, ohne Schlüssel. */
const HYPE = new Map();   // item-id -> 0…1
const hype = it => HYPE.get(it.id) || 0;
async function sparqlPost(q){
  const r = await fetch(SPARQL, {method:'POST', headers:{Accept:'application/sparql-results+json', 'Content-Type':'application/x-www-form-urlencoded'}, body:'query=' + encodeURIComponent(q)});
  if (!r.ok) throw new Error('SPARQL ' + r.status);
  return (await r.json()).results.bindings;
}
async function loadHype(force){
  const c = store.get('fs_hype', null);
  const apply = c => { HYPE.clear(); if (c.items) addPool(c.items); for (const [id, v] of c.score) HYPE.set(id, v); hypeMap(c); dirty = true };
  if (c?.score) apply(c);
  if (!force && c && Date.now() - c.at < 864e5) return;
  try{
    const views = {de:new Map(), en:new Map()};
    const days = [1, 2, 3].map(n => new Date(Date.now() - n*864e5));
    await Promise.all(['de','en'].flatMap(l => days.map(async d => {
      const p = d.toISOString().slice(0,10).split('-');
      const r = await fetch(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${l}.wikipedia/all-access/${p[0]}/${p[1]}/${p[2]}`);
      if (!r.ok) return;
      for (const a of (await r.json()).items?.[0]?.articles || []){
        if (/^(Spezial|Special|Wikipedia|Datei|File|Hauptseite|Main_Page|Portal|Kategorie|Category|Hilfe|Help)[:_]/i.test(a.article) || /^(Hauptseite|Main_Page)$/.test(a.article)) continue;
        const t = a.article.replace(/_/g, ' ');
        views[l].set(t, (views[l].get(t) || 0) + a.views);
      }
    })));
    // welche dieser Artikel sind Filme oder Serien?
    const found = new Map();  // qid -> views
    for (const l of ['de','en']){
      const titles = [...views[l].keys()];
      for (let i = 0; i < titles.length; i += 150){
        const vals = titles.slice(i, i+150).map(t => `"${t.replace(/\\/g,'').replace(/"/g,'\\"')}"@${l}`).join(' ');
        const rows = await sparqlPost(`SELECT ?item ?t WHERE { VALUES ?t { ${vals} } ?a schema:name ?t; schema:isPartOf <https://${l}.wikipedia.org/>; schema:about ?item. ?item wdt:P31 ?c. VALUES ?c { ${FILM_CLS} ${TV_CLS} } }`);
        for (const b of rows){ const q = b.item.value.split('/').pop(); found.set(q, (found.get(q) || 0) + (views[l].get(b.t.value) || 0) * (l === 'de' ? 1 : .25)) }
      }
    }
    const qids = [...found.keys()];
    const need = qids.filter(q => !item('wd:' + q)), items = [];
    for (let i = 0; i < need.length; i += 70) items.push(...await wdHydrate(need.slice(i, i+70)));
    const rec = q => item('wd:' + q) || items.find(r => r.id === 'wd:' + q);
    const yNow = new Date().getFullYear();
    // nur echte, benannte Titel; Neues zählt voll, Älteres nur bei richtig viel Aufmerksamkeit
    const w = q => { const r = rec(q); if (!r?.t || /^Q\d+$/.test(r.t)) return 0; const v = found.get(q) * (r.y >= yNow - 2 ? 1 : .35); return (r.pop || 0) >= 8 || v > 30000 ? v : 0 };
    const ranked = qids.filter(q => w(q) > 0).sort((a,b) => w(b) - w(a)).slice(0, 80);
    const score = ranked.map((q, i) => ['wd:' + q, Math.max(.15, 1 - i / Math.max(ranked.length, 40))]);
    const keep = new Set(ranked.map(q => 'wd:' + q));
    const data = {at:Date.now(), items: items.filter(r => keep.has(r.id) && r.t), score};
    store.set('fs_hype', data); apply(data);
    if (cur === 'entdecken' && deckList.length < 3) fillDeck();
  }catch(e){ /* nächster Versuch beim nächsten Start */ }
}
/* Katalog-Filme laufen unter eigener ID: Hype auf sie übertragen */
function hypeMap(c){
  for (const [id, v] of c.score){
    const x = item(id); if (x) continue;
    const r = (c.items||[]).find(r => r.id === id); if (!r) continue;
    const f = fromWd(r);
    const cat = CATALOG.find(k => k.k === f.k && Math.abs((k.y||0) - (f.y||0)) <= 1 && ((k.w && f.w && norm(k.w) === norm(f.w)) || norm(k.o) === norm(f.o) || norm(k.t) === norm(f.t)));
    if (cat) HYPE.set(cat.id, v);
  }
}
/* Suche: alle Filme & Serien auf Wikidata */
async function wdSearch(q){
  const u = new URL(WD + '/w/api.php');
  const filter = 'haswbstatement:' + [...FILM_CLS.split(' '), ...TV_CLS.split(' ')].map(c => 'P31=' + c.slice(3)).join('|');
  Object.entries({action:'query', list:'search', srsearch:q + ' ' + filter, srlimit:'15', srprop:'', format:'json', origin:'*'}).forEach(([k,v]) => u.searchParams.set(k, v));
  const j = await (await fetch(u)).json();
  const ids = (j.query?.search||[]).map(s => s.title).filter(t => /^Q\d+$/.test(t));
  const known = ids.filter(i => item('wd:' + i)).map(i => item('wd:' + i));
  const recs = await wdHydrate(ids.filter(i => !item('wd:' + i)));
  addPool(recs);
  const rank = new Map(ids.map((id, i) => ['wd:' + id, i]));
  return [...known, ...recs.map(r => item(r.id)).filter(Boolean)]
    .sort((a,b) => (b.pop||0)/(1+rank.get(b.id)/3) - (a.pop||0)/(1+rank.get(a.id)/3));
}
/* Worum geht's? Anfang des Abschnitts „Handlung“ aus Wikipedia (ohne Spoiler: nur die ersten Sätze),
   statt der Einleitung „… ist ein US-amerikanischer Film von … aus dem Jahr …“ */
const PLOT_SEC = {de:/^(handlung|inhalt|story|plot|prämisse|konzept|synopsis|handlung und figuren)$/i, en:/^(plot|premise|synopsis|plot summary|story|storyline|overview)$/i};
const META_RE = /\b(ist|war) (ein|eine)\b[^.]*\b(film|serie|fernsehserie|miniserie|sitcom|anime|mockumentary|dokumentation|zeichentrick)|\b(is|was) an? [^.]*\b(film|series|sitcom|miniseries|anime)\b|handelt es sich um|premiere|uraufführung|erschien|veröffentlicht|kinostart|regie führte|directed by|produced by|box office|einspielergebnis|staffel|episode|folgen?\b|oscar|nominiert|ausgezeichnet/i;
function plotCut(paras, max = 360){
  let out = '';
  for (const p of paras){
    const ss = p.replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+["“”»«]?|$)\s*/g) || [];
    for (const s of ss){
      if (out && (out + s).length > max) return out.trim();
      out += s;
      if (out.length > max * .7) return out.trim();
    }
  }
  return out.trim();
}
async function wikiPlot(lang, page){
  const api = `https://${lang}.wikipedia.org/w/api.php?format=json&origin=*&redirects=1&page=${encodeURIComponent(page.replace(/ /g,'_'))}&action=parse`;
  const s = await (await fetch(api + '&prop=sections')).json();
  const sec = (s.parse?.sections || []).find(x => +x.toclevel === 1 && PLOT_SEC[lang].test(x.line.replace(/<[^>]+>/g, '').trim()));
  if (!sec) return '';
  const h = await (await fetch(api + '&prop=text&disableeditsection=1&section=' + sec.index)).json();
  const doc = new DOMParser().parseFromString(h.parse?.text?.['*'] || '', 'text/html');
  doc.querySelectorAll('sup, .reference, .mw-editsection, table, figure, style, .thumb, .hatnote').forEach(n => n.remove());
  const paras = [...doc.querySelectorAll('p')].map(p => p.textContent.replace(/\[\d+\]/g, '').trim()).filter(t => t.length > 60);
  return plotCut(paras);
}
/* Notlösung: Einleitung ohne die „von außen“-Sätze */
function introPlot(t){
  const ss = (t || '').replace(/\s+/g, ' ').match(/[^.!?…]+(?:[.!?…]+|$)\s*/g) || [];
  return plotCut([ss.filter(s => !META_RE.test(s)).join('')]);
}
/* Details ohne Schlüssel: Schauspieler (Wikidata) + Handlung (Wikipedia) */
function primeIt(it){
  const d = TM['w2:' + it.id];
  if (d){
    if (!it.a?.length && d.cast?.length) it.a = d.cast.slice(0, 3);
    if (d.plot && (CAT.has(it.id) ? !it.p : (d.pv || 0) > (it.pv || 0))){ it.p = d.plot; it.pv = d.pv }
  }
  const t = TM['d:' + it.id];
  if (t){ if (!it.a?.length && t.castFull?.length) it.a = t.castFull.slice(0, 3).map(c => c.n); if (t.plot && !it.p) it.p = t.plot; if (t.poster && it.poster?.includes('image.tmdb.org')) it.poster = t.poster }      // schon mal ein schärferes Plakat gefunden
  return it;
}
async function wdEnrich(it){
  const key = 'w2:' + it.id;
  if (TM[key]) return apply(TM[key]);
  const d = {cast:[], prov:[], plot:'', pv:0};
  const jobs = [];
  if (it.id.startsWith('wd:') && !it.a?.length) jobs.push((async () => {
    const qid = it.id.slice(3);
    const s = await (await fetch(`${WD}/w/rest.php/wikibase/v1/entities/items/${qid}/statements?property=P161`)).json();
    const ids = (s.P161||[]).slice(0, 4).map(x => x.value?.content).filter(Boolean);
    if (!ids.length) return;
    const l = await (await fetch(`${WD}/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=labels&languages=de|en&format=json&origin=*`)).json();
    d.cast = ids.map(i => l.entities?.[i]?.labels?.de?.value || l.entities?.[i]?.labels?.en?.value).filter(Boolean);
  })().catch(() => {}));
  const needPlot = CAT.has(it.id) ? !it.p : (it.pv || 0) < 2;
  if (needPlot && (it.dw || it.w)) jobs.push((async () => {
    // 1. deutscher Abschnitt „Handlung“  2. englischer „Plot“  3. Einleitung ohne Film-Fakten
    if (it.dw){ try{ d.plot = await wikiPlot('de', it.dw) }catch{} }
    if (!d.plot && it.w){ try{ d.plot = await wikiPlot('en', it.w) }catch{} }
    if (d.plot){ d.pv = 2; return }
    const lang = it.dw ? 'de' : 'en', page = it.dw || it.w;
    const j = await (await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.replace(/ /g,'_'))}`)).json();
    d.plot = introPlot(j.extract); d.pv = 1;
  })().catch(() => {}));
  if (!jobs.length) return null;
  await Promise.all(jobs);
  TM[key] = d; saveTM();
  return apply(d);
  function apply(d){
    if (!it.a?.length && d.cast?.length) it.a = d.cast.slice(0, 3);
    if (d.plot && (CAT.has(it.id) ? !it.p : (d.pv || 0) > (it.pv || 0))){ it.p = d.plot; it.pv = d.pv }
    if (S.items[it.id]){ S.items[it.id].a = it.a; S.items[it.id].p = it.p; S.items[it.id].pv = it.pv; save() }
    return d;
  }
}
const isNew = it => it.y && it.y >= new Date().getFullYear() - 1;
/* Bekanntheit 0…1 (Wikidata-Sprachversionen; Katalog zählt als sehr bekannt) */
const popW = it => Math.max(0, Math.min(1, (Math.log10((it.pop ?? 150) + 1) - 1) / 1.5));

/* Kennt man den Titel vom Sehen her? 0…1. Am besten sagt es die Zahl der Stimmen bei TMDB; sonst die Sprachversionen bei Wikipedia (alte Klassiker haben viele, obwohl sie kaum jemand gesehen hat) */
const fame = it => {
  let f = CAT.has(it.id) ? .95 : 0;
  if (it.votes !== undefined) f = Math.max(f, (Math.log10(it.votes * (it.k === 'tv' ? 3 : 1) + 1) - 3) / 1.1);
  else if (it.id.startsWith('wd:')) f = Math.max(f, ((it.pop || 0) - 20) / 50 * (it.y < 1980 ? .4 : it.y < 1990 ? .7 : .85));
  return Math.max(0, Math.min(1, Math.max(f, hype(it) * .9)));
};

/* ---------- Geschmacksprofil ---------- */
function taste(){
  const gw = {}, aw = {}, yw = {}, kw = {}; let nY = 0;
  for (const [id, r] of Object.entries(S.r)){
    const it = item(id); if (!it) continue;
    const w = ({loved:3, seen:1.5, okay:.4, disliked:-1.4, notseen:-.15, dismissed:-1.6, later:1}[r.s] || 0) * (S.profile.favs?.includes(id) || S.profile.favS?.includes(id) ? 2 : 1);
    (it.g||[]).forEach(g => gw[g] = (gw[g]||0) + w);
    if (r.s === 'loved' || r.s === 'seen') (it.a||[]).forEach(a => aw[a] = (aw[a]||0) + (r.s==='loved'?3:1));
    // In welchen Jahren schaut die Person? (gesehen = ja, nicht gesehen = eher nicht)
    if (it.y){ const dec = Math.floor(it.y / 5) * 5; const yv = {loved:1.5, seen:1, okay:.9, disliked:.7, notseen:-.35}[r.s] || 0; yw[dec] = (yw[dec]||0) + yv; nY += Math.abs(yv) }
    if (WATCH(r.s)) kw[it.k] = (kw[it.k]||0) + 1;
  }
  for (const [id, t] of Object.entries(S.likes || {})){ if (t <= 0) continue; const it = item(id); if (!it) continue; (it.g||[]).forEach(g => gw[g] = (gw[g]||0) + 1.2); (it.a||[]).forEach(a => aw[a] = (aw[a]||0) + 1) }
  const max = Math.max(1, ...Object.values(gw));
  for (const g in gw) gw[g] /= max;
  for (const g of S.profile.favG || []) gw[g] = (gw[g] || 0) + .5;
  const ymax = Math.max(1, ...Object.values(yw));
  for (const y in yw) yw[y] /= ymax;
  return {gw, aw, yw, kw, nY};
}
/* Wie sehr mochte man etwas? 5 Popcorns zählen gut dreimal so viel wie 4, 3 noch etwas weniger; 2 sind neutral, 1 zieht ab. „Nicht gesehen“ sagt nichts über den Geschmack. */
const LOVE = {loved:1, seen:.3, gut3:.15, okay:0, disliked:-.8, dismissed:-.8};      // dismissed = Knopf „Kein Interesse“: gar kein Bock
const isFav = id => S.profile.favs?.includes(id) || S.profile.favS?.includes(id);
/* Persönlicher Geschmack für „Für dich“: zählt nicht, wie VIEL man aus einem Genre kennt, sondern wie GUT man es fand –
   immer im Vergleich zur eigenen Durchschnitts-Bewertung. */
function loveTaste(){
  const bit = {}, mask = it => { let m = 0, n = 0; for (const g of it.g || []){ const b = bit[g] ??= Object.keys(bit).length; if (b < 31){ m |= 1 << b; n++ } } return [m, n] };
  const L = [];
  for (const [id, r] of Object.entries(S.r)){ const it = item(id), v = isFav(id) ? 1.3 : LOVE[ratingOf(r)]; if (it && v !== undefined) L.push({it, v, w:WATCH(r.s)}) }
  for (const id of Object.keys(S.likes || {})) if (liked(id) && (!S.r[id] || S.r[id].s === 'notseen')){ const it = item(id); if (it) L.push({it, v:.5}) }
  const W = L.filter(x => x.w), mean = W.length ? W.reduce((s, x) => s + x.v, 0) / W.length : .3;
  // weggewischt = mäßig kein Interesse: zählt leicht gegen ähnliche Titel, viel schwächer als eine Bewertung oder „Kein Interesse“
  for (const [id, [n]] of Object.entries(S.skip || {}).sort((a, b) => b[1][1] - a[1][1]).slice(0, 200)){ const it = item(id); if (it && (!S.r[id] || S.r[id].s === 'notseen') && !liked(id)) L.push({it, v:mean - .45, c:.3 * Math.min(2, n)}) }
  const gs = {}, gn = {}, gd = {};
  for (const x of L){ [x.m, x.n] = mask(x.it); const c = x.c || 1; for (const g of x.it.g || []){ gs[g] = (gs[g] || 0) + (x.v - mean) * c; gn[g] = (gn[g] || 0) + c } }
  for (const g in gs) gd[g] = gs[g] / (gn[g] + 3);           // wenige Bewertungen → vorsichtig
  const pop = m => { let c = 0; while (m){ m &= m - 1; c++ } return c };
  return {gd,
    genre: it => (it.g || []).length ? it.g.reduce((s, g) => s + (gd[g] || 0), 0) / it.g.length : 0,
    // ähnlichste bewertete Titel (gleiche Genre-Mischung, ähnliche Zeit, gleiche Art): fand man die eher 🔥 oder eher 💩?
    near(it){
      const [m, n] = mask(it); if (!n) return 0;
      let a = 0, b = 3;
      for (const x of L){
        const c = pop(m & x.m); if (!c || x.it.id === it.id) continue;
        const sim = (c * c) / (n * x.n), w = sim * sim * (Math.abs((it.y || 2010) - (x.it.y || 2010)) > 20 ? .6 : 1) * (it.k === x.it.k ? 1 : .7) * (x.c || 1);
        a += w * (x.v - mean); b += w;
      }
      return a / b;
    }};
}
const affinity = (it, T) => (it.g||[]).reduce((s,g) => s + (T.gw[g]||0), 0) / Math.sqrt((it.g||[]).length || 1);

/* Reihen-Logik: frühere Teile gesehen? */
function seriesInfo(it){
  if (!it.f) return {};
  const ms = members(it);
  const ordered = ms.filter(m => m.n);
  const earlier = it.n ? ordered.filter(m => m.n < it.n) : ordered;
  return {
    ms, earlier,
    earlierNo: earlier.some(m => st(m.id) === 'notseen'),
    earlierOpen: it.n ? earlier.some(m => !st(m.id)) : false,
    earlierSeen: earlier.length > 0 && earlier.every(m => isWatched(m.id)),
    prevSeen: it.n ? ordered.some(m => m.n === it.n-1 && isWatched(m.id)) : ms.some(m => m.id !== it.id && isWatched(m.id)),
    anyLoved: ms.some(m => m.id !== it.id && st(m.id) === 'loved')
  };
}

/* ---------- Was schon gezeigt wurde (bleibt auch nach dem Schließen gespeichert) ---------- */
S.shown ||= {d:{}, f:{}};                     // d = bei Entdecken gefragt, f = bei „Für dich“ gezeigt
{ const old = store.get('fs_shown', null); if (old){ Object.assign(S.shown.f, old); localStorage.removeItem('fs_shown') } }
const tkey = it => 'k:' + norm(it.o || it.t) + '|' + (it.y || '');
function migrateLater(){
  let n = 0;
  for (const [id, r] of Object.entries(S.r)) if (r.s === 'later'){ (S.likes ||= {})[id] = r.at || Date.now(); delete S.r[id]; n++ }
  if (n) store.set('fs_state', S);
  return n;
}
migrateLater(); migrateSeen();
Object.values(S.items).forEach(dropFakeSeries);      // falsche Reihen aus alten Speicherständen entfernen
if (mergeTwins()) save();
function markShown(it, kind){
  if (!it) return;
  const m = S.shown[kind], now = Date.now();
  m[it.id] = now;
  whenCalm('shown', () => {
    // Früher belegte jeder Titel zwei Plätze (Kennung + Name): Die Liste war schnell voll und längst Gezeigtes kam wieder. Voll? Dann zuerst die Namen raus
    for (const k of ['d','f']){ const e = Object.entries(S.shown[k]); if (e.length > 3000) e.sort((a,b) => b[0].startsWith('k:') - a[0].startsWith('k:') || a[1]-b[1]).slice(0, e.length - 3000).forEach(([x]) => delete S.shown[k][x]) }
    save();
  });
}
/* Bei „Für dich“ weggewischt: S.skip[id] = [wie oft, wann zuletzt]. Reingeschaut und dann weg zählt halb */
S.skip ||= {};
const fySk = new Map(), fyLook = new Set();     // diese Sitzung: Stand vor dem Wegwischen, Titel mit geöffnetem Fenster
function skipIt(it){
  if (fySk.has(it.id) || !fyFree(it.id)) return false;
  const o = S.skip[it.id]; fySk.set(it.id, o || null);
  S.skip[it.id] = [Math.min(9, (o?.[0] || 0) + (fyLook.has(it.id) ? .5 : 1)), Date.now()];
  const e = Object.entries(S.skip); if (e.length > 2500) e.sort((a, b) => a[1][1] - b[1][1]).slice(0, 300).forEach(([x]) => delete S.skip[x]);
  return true;
}
function unskip(id){ if (!fySk.has(id)) return; const o = fySk.get(id); fySk.delete(id); if (o) S.skip[id] = o; else S.skip[id] = [0, Date.now()] }      // zurückgeblättert → doch interessant
/* So viele Tage Pause hat ein Titel noch, der schon mal dran war: je öfter weggewischt, desto länger */
function restDays(it){
  if (S.fyAt?.[it.k === 'tv' ? 'tv' : 'movie'] === it.id && !S.skip[it.id]?.[0]) return 0;      // hier hat man zuletzt aufgehört
  const sd = shownDays(it, 'f'); if (sd === Infinity) return 0;
  const n = S.skip[it.id]?.[0] ?? 1;
  return Math.max(0, (!n ? 3 : n <= .5 ? 10 : n <= 1 ? 21 : n <= 2 ? 75 : 240) - sd);
}
const shownDays = (it, kind) => { const m = S.shown[kind], t = Math.max(m[it.id] || 0, m[tkey(it)] || 0); return t ? (Date.now() - t) / 864e5 : Infinity };
/* Schon bewertet – auch wenn derselbe Film unter anderer Kennung (andere Quelle) im Pool steckt */
function ratedKeys(fy){
  const ks = new Set();
  for (const id of [...Object.keys(S.r), ...Object.keys(S.likes || {}).filter(liked)]){ if (fy && fyFree(id)) continue; const i = item(id); if (!i) continue; const no = tmdbNo(i); if (no) ks.add('#' + i.k + no); if (!i.y) continue; for (const n of new Set([norm(i.o || i.t), norm(i.t)])) for (const y of [i.y - 1, i.y, i.y + 1]) ks.add(i.k + '|' + n + '|' + y) }
  return ks;
}
const isRatedDup = (it, ks) => ks.has('#' + it.k + tmdbNo(it)) || !!it.y && (ks.has(it.k + '|' + norm(it.o || it.t) + '|' + it.y) || ks.has(it.k + '|' + norm(it.t) + '|' + it.y));
/* TMDB-Nummern für alles Bewertete und den ganzen Vorrat: So wird ein Film auch dann wiedererkannt,
   wenn er in einer anderen Quelle anders heißt oder ein anderes Jahr hat. Wird nur einmal pro Titel geholt. */
async function loadTmdbNos(){
  Object.assign(TNO, await idb.get('tmno') || {});
  const want = [...new Set([...Object.keys(S.r), ...Object.keys(S.likes || {}), ...POOL.keys()])].filter(id => /^wd:Q\d+$/.test(id) && !(id in TNO) && item(id));
  try{
    for (let i = 0; i < want.length; i += 500){
      const part = want.slice(i, i + 500);
      const rows = await sparqlPost(`SELECT ?i ?m ?t WHERE { VALUES ?i { ${part.join(' ')} } OPTIONAL { ?i wdt:P4947 ?m } OPTIONAL { ?i wdt:P4983 ?t } }`);
      part.forEach(id => TNO[id] = 0);
      for (const b of rows){ const id = 'wd:' + b.i.value.split('/').pop(), v = item(id)?.k === 'tv' ? b.t : b.m; if (v && !TNO[id]) TNO[id] = +v.value }
    }
  }catch{ /* offline – der Rest kommt beim nächsten Start */ }
  idb.set('tmno', {...TNO});
  cleanDeck(true);
  if (fyPurge() && cur === 'fuerdich' && !fyBusy) renderFY(true);
}
/* Karten, die nicht mehr passen, aus dem vorgeladenen Stapel nehmen: schon bewertet (auch unter anderer Kennung)
   oder Fortsetzung von etwas, das man nicht gesehen hat. keepFront: die sichtbare Karte nicht unter dem Finger wegziehen */
function cleanDeck(keepFront){
  const ks = ratedKeys();
  deckList = deckList.filter((x, i) => (keepFront && !i && !st(x.id) && !isRatedDup(x, ks)) || (!st(x.id) && !isRatedDup(x, ks) && !seriesInfo(x).earlierNo));
}

/* ---------- Entdecken (Swipe-Feed) ---------- */
let deckList = [], history = [], dirty = true, cur = '', riseNext = false;
const skipped = new Set();

const knownTitle = it => CAT.has(it.id) || popW(it) >= .4;
function discoverScore(it, T){
  if (it.y > new Date().getFullYear()) return 0;              // noch nicht erschienen
  // Ziel: Titel zeigen, bei denen man raten würde „könnte er gesehen haben“ –
  // bekannt, passendes Jahrzehnt, passende Genres, gerade im Hype, Reihen-Logik.
  const yf = it.y && T.nY > 6 ? (T.yw[Math.floor(it.y / 5) * 5] || 0) : .3;      // Jahre, in denen die Person schaut
  const kf = (T.kw[it.k] || 0) / Math.max(1, (T.kw.movie || 0) + (T.kw.tv || 0));  // Filme vs. Serien
  let s = .4 + affinity(it, T) * .8 + yf * .9 + kf * .3;
  s += popW(it) * 2.2 + (isNew(it) ? .2 : 0);                 // Bekanntes zuerst, Neues leicht vorne
  s += hype(it) * .8;                                          // gerade angesagt – leicht, die meisten Hypes gehören zu „Für dich“
  if (T.aw && (it.a||[]).some(a => T.aw[a] >= 2)) s += .5;    // Lieblingsschauspieler
  const si = seriesInfo(it);
  if (it.f){
    if (si.earlierNo) return 0;          // Teil 1 nicht gesehen → Fortsetzungen gar nicht fragen
    if (si.earlierOpen) s *= .15;   // erst den früheren Teil fragen
    else if (si.earlierSeen) s *= 1.6;
  }
  const sd = shownDays(it, 'd');               // schon mal gefragt, aber nicht bewertet → monatelang andere zuerst
  if (sd < 30) s *= .01; else if (sd < 120) s *= .2;
  // Entdecken = Bekanntes bewerten. Unbekanntes gehört zu „Für dich“ und kommt hier nur, wenn sonst nichts mehr übrig ist.
  if (!knownTitle(it)) s *= .05;
  if (it.y >= new Date().getFullYear()) s *= .3;   // ganz neu → hat man meist noch nicht gesehen, kommt bei „Für dich“
  if (shownDays(it, 'f') < 60) s *= .02;      // lief schon bei „Für dich“ → hier nicht nochmal
  return s * (.55 + Math.random() * .9);
}
function nextCandidates(n){
  const T = taste(), inDeck = new Set(deckList.map(x => x.id)), inFy = new Set(Object.values(FYS).concat({recs}).flatMap(o => (o.recs || []).map(r => r.it.id)));
  const ks = ratedKeys();
  const all = [...CATALOG, ...POOL.values()].filter(it => !st(it.id) && !liked(it.id) && !inDeck.has(it.id) && !inFy.has(it.id) && !skipped.has(it.id) && !isRatedDup(it, ks));
  return all.map(it => [discoverScore(it, T), it]).filter(x => x[0] > 0).sort((a,b) => b[0]-a[0]).slice(0, n).map(x => x[1]);
}
const DECK_N = 5;          // 5 Karten im Voraus → Cover sind schon geladen, bevor man hinkommt
function fillDeck(){
  while (deckList.length < DECK_N){
    const [c] = nextCandidates(1);
    if (!c) break;
    deckList.push(c);
  }
  renderDeck();
}
function cardHTML(it, back){
  primeIt(it);
  const si = seriesInfo(it);
  const fr = it.f ? `<span class="tag fr">${it.n ? 'Teil ' + it.n : esc(frName(it))}</span>` : '';
  const pu = knownPoster(it);
  return `<div class="cardx ${back?'back':''}" data-id="${esc(it.id)}">
    <div class="bg" ${pu ? `style="background-image:url('${esc(pu)}')"` : ''}></div>
    <div class="stamp s-notseen">Nicht gesehen</div><div class="stamp s-like">🔖 Watchlist</div>${RATE5.map(k => `<div class="stamp pst s-${k}">${pkn(NUM[k])}</div>`).join('')}
    <div class="cbtns"><button class="cb c-like" data-rate="like" aria-label="Auf die Watchlist" title="Auf die Watchlist">${ICON.like}</button></div>
    <div class="in">
      <div class="pwrap">${posterSlot(it)}</div>
      <div class="info">
        <h2 class="ttl">${esc(it.t)}</h2><div class="plogos">${provLogos(cachedDet(it), it)}</div>
        <div class="meta">${hype(it) > .4 ? '<span class="tag hot">🔥 Trend</span>' : isNew(it) ? '<span class="tag neu">Neu</span>' : ''}${fr}<span>${esc(it.y||'')}</span><span>·</span><span>${typeName(it)}</span>${(it.g||[]).slice(0,3).map(gTag).join('')}</div>
        <div class="cast">${it.a?.length ? 'Mit <b>'+it.a.slice(0,3).map(esc).join(', ')+'</b>' : ''}</div>
        <div class="plot">${esc(it.p||'')}</div>
        <div class="cfoot"><button class="more" data-more="${esc(it.id)}">Mehr Infos</button></div>
      </div>
    </div></div>`;
}
function topUpDeck(){ while (deckList.length < DECK_N){ const [c] = nextCandidates(1); if (!c) break; deckList.push(c) } }
function cardDetails(deck){
  warmPosters(deckList.slice(1, DECK_N), true);
  deckList.slice(3, DECK_N).forEach(it => details(it).catch(() => {}));      // Beschreibung schon vorher holen
  deckList.slice(0,3).forEach(it => details(it).then(d => {
    const c = deck.querySelector(`.cardx[data-id="${CSS.escape(it.id)}"]`); if (!c) return;
    if (it.a?.length) c.querySelector('.cast').innerHTML = 'Mit <b>'+it.a.slice(0,3).map(esc).join(', ')+'</b>';
    c.querySelector('.plot').textContent = plotOf(it);
    setLogos(c.querySelector('.plogos'), d, it); freshPoster(c, it, true);
  }).catch(()=>{}));
}
/* Nach dem Bewerten: alte Karte raus, hintere Karte wird (ohne Neuaufbau) zur vorderen */
function advanceDeck(old){
  const deck = $('#deck');
  topUpDeck();
  const front = deck.querySelector('.cardx.back');
  if (!front || front.dataset.id !== deckList[0]?.id){ old?.remove(); renderDeck(); return }
  old?.remove();
  front.classList.remove('back', 'fadein');
  front.style.transition = 'none'; front.style.transform = ''; front.style.opacity = '';
  void front.offsetWidth; front.style.transition = '';
  if (deckList[1]){
    deck.insertAdjacentHTML('afterbegin', cardHTML(deckList[1], true));
    deck.querySelector('.cardx.back').classList.add('fadein');
    fillPosters(deck);
  }
  bindDrag(front);
  cardDetails(deck);
  updateCount();
  markShown(deckList[0], 'd');
}
function renderDeck(force){
  const deck = $('#deck');
  // Stehen schon die richtigen Karten da? Dann nichts neu bauen (sonst blitzen Cover & Text kurz neu auf)
  const fr = deck.querySelector('.cardx:not(.back)');
  if (!force && deckList.length && fr && fr.dataset.id === deckList[0].id && !fr.style.transform){
    const bk = deck.querySelector('.cardx.back');
    if ((bk?.dataset.id || '') !== (deckList[1]?.id || '')){
      bk?.remove();
      if (deckList[1]){ deck.insertAdjacentHTML('afterbegin', cardHTML(deckList[1], true)); deck.querySelector('.cardx.back').classList.add('fadein'); fillPosters(deck) }
    }
    updateCount();
    return;
  }
  if (!deckList.length){
    deck.innerHTML = `<div class="empty"><div><h3 class="ttl">Alles durchgeswiped!</h3><p>Such gezielt nach Filmen${S.key?'':' oder hinterlege im Profil einen TMDB-Schlüssel für unendlich viele Titel'}.</p></div></div>`;
    return;
  }
  deck.innerHTML = deckList.slice(0,2).reverse().map((it,i,a) => cardHTML(it, i < a.length-1)).join('');
  if (riseNext){ riseNext = false; deck.querySelector('.cardx.back')?.classList.add('fadein') }
  fillPosters(deck);
  cardDetails(deck);
  bindDrag(deck.querySelector('.cardx:not(.back)'));
  updateCount();
  markShown(deckList[0], 'd');
}
function updateCount(){
  const n = Object.keys(S.r).length, w = Object.values(S.r).filter(r => WATCH(r.s)).length;
  $('#undo').disabled = !history.length;
  const u = $('#unlock'), done = w >= UNLOCK;
  if (done) delete u.dataset.open; else u.dataset.open = '1';
  u.classList.toggle('done', done); u.hidden = done;
  u.querySelector('i').style.width = Math.min(100, w/UNLOCK*100) + '%';
  u.querySelector('span').textContent = done ? `„Für dich“ ist bereit – ${w} gesehene Titel` : `Noch ${UNLOCK-w} gesehene Titel bis zu deiner „Für dich“-Seite`;
}
/* Beim Bewerten fliegen HINTER dem gedrückten Popcorn Teilchen heraus, je nach Stufe: 1 verkohlte Krümel und Rauch, 2 ein paar matte Krümel,
   3 und 4 Popcorn, 5 Goldflöckchen mit Leuchten. Bahnen vorher ausgerechnet, nur Verschieben/Drehen/Skalieren → läuft in der Grafikkarte */
const FXP = {   // Anzahl, Tempo, Schwerkraft, Dauer in s, was fliegt
  disliked:{n:10, v:150, g:560, t:1, k:'burnt'}, okay:{n:8, v:135, g:430, t:.9, k:'dull'}, gut3:{n:9, v:190, g:460, t:1, k:'p3'}, seen:{n:13, v:235, g:460, t:1.05, k:'p4'}, loved:{n:26, v:280, g:260, t:1.35, k:'gold'}, like:{n:0}};
function burst(btn, s){
  const F = FXP[s]; if (!btn || !F || document.hidden) return;
  const app = $('#app'), a = app.getBoundingClientRect(), ic = btn.querySelector('.emo,svg') || btn, r = ic.getBoundingClientRect(); if (!r.width) return;
  const box = document.createElement('div'); box.className = 'fxl fx-' + s; box.style.cssText = `left:${r.left + r.width / 2 - a.left}px;top:${r.top + r.height / 2 - a.top}px`;
  const add = (cls, w, h = w) => { const el = document.createElement('i'); el.className = cls; el.style.cssText = `width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px`; box.append(el); return el };
  const rnd = (p, q) => p + Math.random() * (q - p), N = 24;
  if (s === 'loved' || s === 'like') add('fx-glow', s === 'like' ? 70 : 150).animate([{transform:'scale(.2)', opacity:0}, {opacity:1, offset:.25}, {transform:'scale(1.15)', opacity:0}], {duration:s === 'like' ? 500 : 900, easing:'ease-out', fill:'both'});
  if (s === 'disliked') for (let i = 0; i < 4; i++){
    const x = rnd(-14, 14); add('fx-smoke', rnd(16, 26)).animate([{transform:`translate(${x}px,-4px) scale(.4)`, opacity:0}, {opacity:.55, offset:.3}, {transform:`translate(${x * 1.8}px,${rnd(-62, -42)}px) scale(1.5)`, opacity:0}], {duration:rnd(800, 1100), delay:i * 90, easing:'ease-out', fill:'both'});
  }
  for (let i = 0; i < F.n; i++){
    const pop = F.k === 'p3' || F.k === 'p4' || (F.k === 'gold' && i % 6 === 0), gold = F.k === 'gold' && !pop, sz = pop ? rnd(12, 19) : gold ? rnd(4, 9) : rnd(4, 8);
    const el = add(pop ? 'pk ' + (F.k === 'gold' ? 'p5' : F.k) : 'fx-c ' + F.k, sz, gold ? sz * rnd(.6, 1) : sz);
    const ang = (i + rnd(.15, .85)) / F.n * Math.PI * 2, v = F.v * rnd(.55, 1.1), vx = Math.cos(ang) * v, vy = Math.sin(ang) * v - F.v * .45, rot = rnd(-420, 420), flip = gold ? rnd(500, 1100) : 0, T = F.t * rnd(.8, 1.1), K = [];
    for (let j = 0; j <= N; j++){
      const p = j / N, t = p * T, d = (1 - Math.exp(-2.6 * t)) / 2.6;                 // Luft bremst
      K.push({transform:`translate(${(vx * d).toFixed(1)}px,${(vy * d + F.g * t * t * .28).toFixed(1)}px) rotate(${(rot * p).toFixed(0)}deg)${flip ? ` rotateX(${(flip * p).toFixed(0)}deg)` : ''} scale(${Math.min(1, .3 + p * 6).toFixed(2)})`, opacity:p > .6 ? +((1 - p) / .4).toFixed(2) : 1});
    }
    el.animate(K, {duration:T * 1000, delay:rnd(0, 60), fill:'both'});
  }
  // das Gedrückte selbst liegt oben drauf und hüpft kurz
  if (F.n){ const top = add('fx-top', r.width, r.height); top.innerHTML = pk(NUM[s]); const m = Math.min(r.width, r.height) * .86; top.firstChild.style.cssText = `width:${m}px;height:${m}px`;
    top.animate([{transform:'scale(.8)'}, {transform:`scale(${s === 'loved' ? 1.5 : 1.3})`, offset:.35}, {transform:'scale(1.12)', opacity:1, offset:.65}, {transform:'scale(1)', opacity:0}], {duration:560, easing:'ease-out', fill:'both'}) }
  app.append(box); setTimeout(() => box.remove(), 1800);
  btn.classList.remove('fx-tap'); void btn.offsetWidth; btn.classList.add('fx-tap');
}
/* Wohin die Karte je Bewertung wegfliegt – „Zurück“ holt sie von genau dort wieder */
const FLY = {seen:'translate(115%,0) rotate(7deg)', gut3:'translate(110%,45%) rotate(9deg) scale(.95)', notseen:'translate(-115%,0) rotate(-7deg)', loved:'translate(0,-110%) scale(.96)', disliked:'translate(0,110%) scale(.96)', okay:'translate(70%,90%) rotate(5deg) scale(.92)', like:'translate(40%,-60%) scale(.6)'};
let flying = false;
function rate(s, viaDrag){
  const it = deckList[0]; if (!it || flying) return;
  flying = true;
  const el = $('#deck .cardx:not(.back)');
  burst(s === 'like' ? el?.querySelector('.c-like') : $(`.acts .act[data-s="${s}"]`), s);
  history.push({id:it.id, prev:st(it.id), it, s, like:s === 'like'});
  if (s === 'like'){ setLike(it, true); skipped.add(it.id) } else setStatus(it, s);
  const fly = FLY[s];
  if (el){
    el.style.transition = 'transform .42s cubic-bezier(.3,.7,.3,1), opacity .38s ease'; el.style.transform = fly; el.style.opacity = '0';
    const st2 = el.querySelector('.s-'+s); if (st2 && !viaDrag){ st2.style.transition = 'opacity .2s'; st2.style.opacity = .85 }
  }
  const bk = $('#deck .cardx.back');
  if (bk){ bk.style.transition = 'transform .4s cubic-bezier(.2,.8,.2,1), opacity .4s ease'; bk.style.transform = 'none'; bk.style.opacity = '1' }
  setTimeout(() => {
    flying = false;
    deckList.shift(); advanceDeck(el);
    afterRate(it, s);
  }, viaDrag ? 260 : 320);
}
async function afterRate(it, s){
  if (!WATCH(s) && s !== 'notseen') return;
  try{ await tmdbCollection(it) }catch{}
  const len = deckList.length;
  cleanDeck(true);
  if (deckList.length !== len && cur === 'entdecken'){ topUpDeck(); renderDeck() }
  if (WATCH(s) && st(it.id) === s) queueNext(it);
}
/* ---- Der nächste Teil einer Reihe ----
   Es wird nicht nach anderen Teilen gefragt. Der nächste offene Teil rückt im Feed nach vorne: nach dem ersten bewerteten Teil als übernächste Karte, danach immer direkt hinterher */
function nextPart(it){
  if (!it.f || st(it.id) === 'disliked') return null;
  const ks = ratedKeys(true), ms = members(it).filter(m => m.k === it.k), pos = m => m.n || (m.y || 0);
  if (ms.some(m => st(m.id) === 'dismissed')) return null;
  const open = ms.filter(m => m.id !== it.id && !st(m.id) && fyFree(m.id) && !isRatedDup(m, ks) && !soonIds.has(m.id) && m.y && m.y <= new Date().getFullYear() && !seriesInfo(m).earlierNo).sort((a, b) => pos(a) - pos(b));
  return open.find(m => pos(m) > pos(it)) || open[0] || null;
}
function queueNext(it){
  const m = nextPart(it); if (!m) return;
  const chain = members(it).some(x => x.id !== it.id && isWatched(x.id));
  if (cur === 'entdecken'){                                // Karte 0 und 1 liegen schon da
    deckList = deckList.filter((x, i) => i < 2 || x.id !== m.id);
    if (!deckList.some(x => x.id === m.id)) deckList.splice(Math.min(deckList.length, chain ? 2 : 3), 0, m);
    return;
  }
  if (FYG.length && !fygMatch(m)) return;
  const k = m.k === 'tv' ? 'tv' : 'movie', here = k === fyK, o = here ? {recs, rest:fyRest, idx:fyIdx} : FYS[k]; if (!o?.recs?.length) return;
  if (here && fyBusy) return void setTimeout(() => { if (!st(m.id)) queueNext(it) }, 450);
  const at = o.idx + (chain ? 1 : 2), is = o.recs.findIndex((r, i) => i > o.idx && r.it.id === m.id);
  if (is > 0 && is <= at) return;
  if (is > 0) o.recs.splice(is, 1);
  const r = o.rest.findIndex(x => x.it.id === m.id); if (r >= 0) o.rest.splice(r, 1);
  o.recs.splice(Math.min(at, o.recs.length), 0, {it:m, fm:fame(m), score:50, reason:'Nächster Teil: ' + frName(m)});
  if (here && cur === 'fuerdich') fySync(true);
}
/* Kommt demnächst Teil 3, obwohl Teil 1 noch offen ist? Dann steht dort Teil 1. Nur bei Karten, die noch nicht aufgebaut sind */
async function fyOrder(r){
  if (r.it.k !== 'movie' || r.ord) return; r.ord = true;
  await tmdbCollection(r.it);
  const l = recs, i = l.indexOf(r), si = seriesInfo(r.it); if (i < fyIdx + 4 || !(si.earlierNo || si.earlierOpen)) return;
  const ks = ratedKeys(true), m = si.earlierNo ? null : si.earlier.filter(x => !st(x.id) && fyFree(x.id) && !isRatedDup(x, ks)).sort((a, b) => a.n - b.n)[0];
  if (!m || (FYG.length && !fygMatch(m)) || l.some((x, n) => n < i && x.it.id === m.id)) return void l.splice(i, 1);
  const j = l.findIndex(x => x.it.id === m.id); if (j > i) l.splice(j, 1);
  const q = fyRest.findIndex(x => x.it.id === m.id); if (q >= 0) fyRest.splice(q, 1);
  l[i] = {it:m, fm:fame(m), score:r.score, reason:null, ord:true};
}
/* Reihen der Filme, die man kennt, im Hintergrund vervollständigen (einmal pro Start): die zuletzt bewerteten und ein paar ältere, nacheinander */
let serRun = false;
async function seriesSoon(){
  if (serRun || !S.key) return; serRun = true;
  await tmReady;
  const l = Object.entries(S.r).filter(([, r]) => WATCH(r.s)).sort((a, b) => b[1].at - a[1].at).map(([id]) => item(id)).filter(x => x?.k === 'movie');
  for (const it of [...l.slice(0, 30), ...l.slice(30).sort(() => Math.random() - .5).slice(0, 30)]) try{ await new Promise(r => whenCalm('ser', r)); await tmdbCollection(it) }catch{}
  dirty = true;
}
$('#undo').onclick = () => {
  if (flying) return;                                  // Karte ist noch unterwegs
  const h = history.pop(); if (!h) return;
  if (h.like){ setLike(h.it, false); skipped.delete(h.id) } else setStatus(h.it, h.prev);
  deckList = deckList.filter(x => x.id !== h.id); deckList.unshift(h.it);
  renderDeck(true);
  // Wegfliegen rückwärts: Karte kommt von ihrer Seite zurück, die bisherige rutscht wieder dahinter
  const deck = $('#deck'), el = deck.querySelector('.cardx:not(.back)'), bk = deck.querySelector('.cardx.back'), ease = 'cubic-bezier(.2,.8,.2,1)';
  if (!el || !FLY[h.s]) return;
  el.animate([{transform:FLY[h.s], opacity:0}, {opacity:1, offset:.5}, {transform:'none', opacity:1}], {duration:460, easing:ease});
  el.querySelector('.s-' + h.s)?.animate([{opacity:.85}, {opacity:.85, offset:.4}, {opacity:0}], {duration:560});
  if (bk){ const c = getComputedStyle(bk); bk.animate([{transform:'none', opacity:1}, {transform:c.transform, opacity:c.opacity}], {duration:460, easing:ease}) }
};
$$('.acts .act[data-s]').forEach(b => b.onclick = () => rate(b.dataset.s));
document.addEventListener('keydown', e => {
  if (cur !== 'entdecken' || $('#sheet').classList.contains('on') || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  const m = {ArrowRight:'seen', ArrowLeft:'notseen', ArrowUp:'loved', ArrowDown:'disliked', l:'like', L:'like'}[e.key];
  if (m){ e.preventDefault(); rate(m) }
  if (e.key === 'z' && (e.ctrlKey||e.metaKey)) $('#undo').click();
});
function bindDrag(el){
  if (!el) return;
  let x0, y0, dx = 0, dy = 0, on = false, moved = false;
  const stamps = s => el.querySelectorAll('.stamp').forEach(n => n.style.opacity = n.classList.contains('s-'+s) ? Math.min(1, Math.max(Math.abs(dx),Math.abs(dy))/110) : 0);
  const dir = () => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'seen' : 'notseen') : (dy < 0 ? 'loved' : 'disliked');
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('button,a')) return;
    on = true; moved = false; x0 = e.clientX; y0 = e.clientY; dx = dy = 0;
    el.setPointerCapture(e.pointerId); el.style.transition = 'none';
  });
  el.addEventListener('pointermove', e => {
    if (!on) return;
    dx = e.clientX - x0; dy = e.clientY - y0;
    if (Math.hypot(dx,dy) > 6) moved = true;
    el.style.transform = `translate(${dx}px,${dy}px) rotate(${dx/22}deg)`;
    stamps(dir());
    const bk = el.parentNode?.querySelector('.cardx.back'), p = Math.min(1, Math.hypot(dx,dy)/140);
    if (bk){ bk.style.transition = 'none'; bk.style.transform = `scale(${.95+.05*p}) translateY(${10-10*p}px)`; bk.style.opacity = .6+.4*p }
  });
  const end = () => {
    if (!on) return; on = false;
    const far = Math.max(Math.abs(dx), Math.abs(dy)) > 100;
    if (far){ buzz(); rate(dir(), true) }
    else {
      el.style.transition = 'transform .45s cubic-bezier(.2,.9,.25,1.15)'; el.style.transform = ''; stamps('');
      const bk = el.parentNode?.querySelector('.cardx.back'); if (bk){ bk.style.transition = 'transform .4s ease, opacity .4s'; bk.style.transform = ''; bk.style.opacity = '' }
      if (!moved) openDetail(deckList[0], el);
    }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
$('#deck').addEventListener('click', e => { const r = e.target.closest('[data-rate]'); if (r) return rate(r.dataset.rate); const b = e.target.closest('[data-more]'); if (b) openDetail(item(b.dataset.more), b.closest('.cardx')) });

/* ---------- Für dich ---------- */
/* ---------- Wer steckt dahinter? Regie & Besetzung aus Wikidata ----------
   Damit „Für dich“ aus ALLEN deinen Filmen ein Bild bekommt: Welche Regie, welche Schauspieler tauchen bei dir öfter auf? */
const PPL = new Map();                          // Titel-id → {d:[Regie-QIDs], c:[Besetzungs-QIDs]}
const PNAME = store.get('fs_pname', {});        // QID → Name
const pplLoaded = idb.get('ppl').then(v => { if (v) for (const k in v) if (!PPL.has(k)) PPL.set(k, v[k]) }).catch(() => {});
const qidOfUri = u => String(u).split('/').pop();
async function loadPeople(){
  await pplLoaded;
  const want = [...new Map([...CATALOG, ...POOL.values(), ...Object.values(S.items).map(x => item(x.id))].filter(it => it && !PPL.has(it.id)).map(it => [it.id, it])).values()];
  if (!want.length) return namePeople();
  const qOf = new Map(want.filter(it => it.id.startsWith('wd:')).map(it => [it.id.slice(3), it.id]));
  // Katalog-Titel haben keine Wikidata-Kennung → über den englischen Wikipedia-Titel nachschlagen
  const cat = want.filter(it => !it.id.startsWith('wd:') && it.w), wt = it => it.w.replace(/_/g, ' ');
  for (let i = 0; i < cat.length; i += 80){
    const ch = cat.slice(i, i + 80);
    try{
      const rows = await sparqlPost(`SELECT ?t ?item WHERE { VALUES ?t { ${ch.map(it => JSON.stringify(wt(it)) + '@en').join(' ')} } ?a schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?t }`);
      for (const b of rows){ const it = ch.find(x => wt(x) === b.t.value); if (it) qOf.set(qidOfUri(b.item.value), it.id) }
    }catch{ return }
  }
  const qs = [...qOf.keys()], ids = v => (v?.value || '').split(' ').filter(Boolean).map(qidOfUri);
  let n = 0;
  for (let i = 0; i < qs.length; i += 100){
    const ch = qs.slice(i, i + 100);
    try{
      const rows = await sparqlPost(`SELECT ?item (GROUP_CONCAT(DISTINCT ?d0;separator=" ") AS ?d) (GROUP_CONCAT(DISTINCT ?c0;separator=" ") AS ?c) WHERE { VALUES ?item { ${ch.map(q => 'wd:' + q).join(' ')} } OPTIONAL { ?item wdt:P57 ?d0 } OPTIONAL { ?item wdt:P161 ?c0 } } GROUP BY ?item`);
      for (const b of rows){ const id = qOf.get(qidOfUri(b.item.value)); if (id){ PPL.set(id, {d:ids(b.d), c:ids(b.c).slice(0, 40)}); n++ } }
      for (const q of ch){ const id = qOf.get(q); if (id && !PPL.has(id)) PPL.set(id, {d:[], c:[]}) }
    }catch{ break }                                // Wikidata ausgelastet → beim nächsten Start weiter
  }
  if (n){ idb.set('ppl', Object.fromEntries(PPL)); dirty = true }
  await namePeople();
}
/* Wer fällt bei dir auf? Gefeiert zählt viel, gesehen etwas, „Nicht gefeiert“ zieht ab */
function peopleTaste(){
  const pw = {}, pc = {};
  const add = (id, w) => {
    const p = PPL.get(id); if (!p) return;
    const fav = S.profile.favs?.includes(id) || S.profile.favS?.includes(id) ? 2 : 1, cw = 2 / Math.sqrt(Math.max(4, p.c.length));   // große Besetzung → pro Person weniger
    for (const [k, x] of [...p.d.map(q => ['d' + q, 1.6]), ...p.c.map(q => ['c' + q, cw])]){
      pw[k] = (pw[k] || 0) + w * x * fav;
      if (w > 0) (pc[k] ||= []).push(id);
    }
  };
  for (const [id, r] of Object.entries(S.r)){ const w = {loved:4, seen:1, disliked:-3, dismissed:-1.5}[r.s]; if (w) add(id, w) }
  for (const [id, t] of Object.entries(S.likes || {})) if (t > 0 && !S.r[id]) add(id, .8);
  return {pw, pc};
}
async function namePeople(){
  const {pc} = peopleTaste();
  const need = Object.keys(pc).filter(k => pc[k].length >= 2).map(k => k.slice(1)).filter(q => !(q in PNAME));
  for (let i = 0; i < need.length && i < 600; i += 50){
    const ch = need.slice(i, i + 50);
    try{
      const l = await (await fetch(`${WD}/w/api.php?action=wbgetentities&ids=${ch.join('|')}&props=labels&languages=de|en&format=json&origin=*`)).json();
      for (const q of ch) PNAME[q] = l.entities?.[q]?.labels?.de?.value || l.entities?.[q]?.labels?.en?.value || '';
    }catch{ break }
  }
  if (need.length){ store.set('fs_pname', PNAME); dirty = true }
}
let pnT = 0; const namePeopleSoon = () => { clearTimeout(pnT); pnT = setTimeout(() => namePeople().catch(() => {}), 1500) };
/* Ähnlichkeit zweier Titel: gemeinsame Genres, Regie, Besetzung */
function simScore(a, b, pa){
  if (a.id === b.id) return 0;
  let s = (a.g || []).filter(g => (b.g || []).includes(g)).length;
  const pb = PPL.get(b.id);
  if (pa && pb){ s += pa.d.filter(q => pb.d.includes(q)).length * 2; s += Math.min(3, pa.c.filter(q => pb.c.includes(q)).length * .8) }
  s += Math.min(2, (a.a || []).filter(x => (b.a || []).includes(x)).length * .8);
  return s;
}
let REC = null;     // Geschmacks-Bild der letzten Berechnung (für die Begründungen)
/* Begründung aus dem Gesamtbild – nie mehr „weil du diesen einen Film gesehen hast“ */
function recReason(it){
  if (!REC) return '';
  const {P, LT, watched} = REC, pp = PPL.get(it.id);
  const strong = (k, min) => (P.pc[k]?.length || 0) >= min && P.pw[k] > 0 && PNAME[k.slice(1)];
  if (pp){
    const d = pp.d.map(q => 'd' + q).filter(k => strong(k, 2)).sort((a, b) => P.pw[b] - P.pw[a])[0];
    if (d) return `Regie: ${PNAME[d.slice(1)]} · ${P.pc[d].length} Filme von dieser Regie kennst du`;
    const c = pp.c.map(q => 'c' + q).filter(k => strong(k, 3)).sort((a, b) => P.pw[b] - P.pw[a])[0];
    if (c) return `Mit ${PNAME[c.slice(1)]} · kennst du aus ${P.pc[c].length} deiner Titel`;
  }
  const sl = watched.filter(w => w.s === 'loved' || isFav(w.it.id)).map(w => [simScore(it, w.it, pp), w.it]).filter(x => x[0] >= 3)
    .map(x => [x[0] + hue(it.id + x[1].id) / 300, x[1]]).sort((a, b) => b[0] - a[0]).slice(0, 2);      // bei Gleichstand nicht immer dieselben nennen
  if (sl.length === 2) return `Wie deine Top-Filme „${sl[0][1].t}“ & „${sl[1][1].t}“`.replace('Filme', it.k === 'tv' ? 'Titel' : 'Filme');
  const sim = watched.map(w => [simScore(it, w.it, pp), w.it]).filter(x => x[0] >= 3).sort((a, b) => b[0] - a[0]).slice(0, 3);
  if (sim.length >= 2) return `Ähnlich wie ${sim.slice(0, -1).map(x => '„' + x[1].t + '“').join(', ')} & „${sim[sim.length - 1][1].t}“`;
  if (hype(it) > .55) return '🔥 Gerade überall angesagt';
  const top = (it.g || []).filter(g => (LT.gd[g] || 0) > .04).sort((a, b) => LT.gd[b] - LT.gd[a]).slice(0, 2);
  if (top.length) return `Findest du oft richtig gut: ${top.join(' · ')}`;
  return isNew(it) ? 'Neu erschienen' : '';
}

let recs = [], fyRest = []; const fySeen = new Set();
/* Oben umschaltbar wie bei TikTok: Filme | Serien. Jede Seite merkt sich ihre eigene Position. */
let fyK = S.fyK === 'tv' ? 'tv' : 'movie';
const FYS = {};
/* „Für dich“ zeigt nur, was man noch nicht geschaut hat. „Nicht gesehen“ gehört dazu (ab dem nächsten Tag): Das sind meist genau die bekannten Filme, die man irgendwann mal gucken wollte */
const fyFree = id => { const r = S.r[id]; return (!r || (r.s === 'notseen' && Date.now() - (r.at || 0) > 864e5)) && !liked(id) && !hasSn(id) };
/* keepN: so viele Karten vorne bleiben stehen (die hat man schon gesehen), der Rest wird neu gemischt */
function buildRecs(keepN = 0){
  const T = taste(), LT = loveTaste();
  const ks = ratedKeys(true), twin = new Set(), front = recs.slice(0, keepN), have = new Set(front.map(r => r.it.id));
  const keep = front.filter((r, i) => i <= fyIdx || (fyFree(r.it.id) && !isRatedDup(r.it, ks)));   // auch vorgeladene Karten nochmal prüfen
  const watched = Object.entries(S.r).filter(([,r]) => r.s==='seen'||r.s==='loved').map(([id,r]) => ({it:item(id), s:r.s})).filter(x => x.it);
  const pool = new Map([...CATALOG, ...POOL.values(), ...Object.values(S.items)].map(i => [i.id, i]));
  const out = [], inDeck = new Set(deckList.map(x => x.id)), P = peopleTaste();
  REC = {P, T, LT, watched};
  if (Object.keys(P.pc).some(k => P.pc[k].length >= 2 && !(k.slice(1) in PNAME))) namePeopleSoon();
  for (const it of pool.values()){
    if (have.has(it.id) || inDeck.has(it.id)) continue;
    if ((it.k === 'tv' ? 'tv' : 'movie') !== fyK) continue;
    if (FYG.length && !fygMatch(it)) continue;                      // oben gewählte Genres (alle müssen passen)
    if (!fyFree(it.id) || isRatedDup(it, ks)) continue;            // schon bewertet/geliked (auch „Nicht gesehen“) → nie doppelt
    if (it.y > new Date().getFullYear()) continue;
    const old = st(it.id) === 'notseen';
    const si = seriesInfo(it);
    if (!old && !si.prevSeen && shownDays(it, 'd') < 90) continue;                 // gerade bei Entdecken gefragt → nicht auch hier
    const tk = it.k + tkey(it); if (twin.has(tk)) continue; twin.add(tk);      // derselbe Film aus zwei Quellen
    if (si.earlierNo || soonIds.has(it.id)) continue;              // Teil 1 nicht gesehen → Fortsetzung bringt nichts
    // Gesamtbild: was du 🔥 fandest (Genres & ähnliche Titel) + Regie & Schauspieler; was du oft schaust zählt nur noch etwas
    let score = affinity(it, T) * 1.2 + LT.genre(it) * 4 + LT.near(it) * 6 + (FYG.length ? fygPure(it) : 0), reason = null, nx = false;
    const acts = (it.a||[]).filter(a => T.aw[a]);
    score += Math.min(2.5, acts.reduce((s,a) => s + T.aw[a], 0) * .35);
    const pp = PPL.get(it.id);
    if (pp){
      for (const q of pp.d){ const k = 'd' + q, w = P.pw[k]; if (w) score += Math.max(-3, Math.min(3, w * ((P.pc[k]?.length || 0) >= 2 ? .6 : .2))) }
      let cs = 0; for (const q of pp.c){ const k = 'c' + q, w = P.pw[k]; if (w) cs += w * ((P.pc[k]?.length || 0) >= 2 ? .6 : .15) }
      score += Math.max(-2, Math.min(4, cs));
    }
    if (it.f){
      const vs = si.ms.filter(m => m.id !== it.id && isWatched(m.id)).map(m => LOVE[st(m.id)]);
      const sv = vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : 0;       // wie fandest du die Reihe bisher?
      if (sv < 0) score += sv * 7;                                  // Reihe war 💩 → nicht weiter empfehlen
      else if (si.earlierOpen) score -= 14;                         // erst der frühere Teil, dann dieser
      else if (si.prevSeen){ score += 2 + sv * 5; reason = (it.n ? 'Nächster Teil: ' : 'Aus der Welt von ') + frName(it);
        // die Reihe gerade erst angefangen → der nächste Teil kommt bald, lässt über drei Wochen nach
        const age = (Date.now() - Math.max(...si.ms.filter(m => isWatched(m.id)).map(m => S.r[m.id].at || 0))) / 864e5;
        if (it.n && age < 21){ nx = true; score += 9 * (1 - age / 21) } }
    }
    // Empfehlungen zu deinen Filmen: 🔥-Filme zählen viel, „Gut“ wenig, schlechte ziehen ab
    if (it.recFrom?.length) score += Math.max(-3, Math.min(5.5, it.recFrom.reduce((s, id) => s + (isFav(id) ? 2.4 : (LOVE[st(id)] || 0) * 2), 0)));
    // Qualität bei TMDB: gut bewertet nach vorne, schwach bewertet oder kaum bekannt nach hinten
    if (it.votes !== undefined) score += it.votes < 150 && !isNew(it) ? -2.5 : it.va ? Math.max(-4, Math.min(3, (it.va - 6.6) * 2.4)) : 0;
    // Bekannt? Was man vom Sehen her kennt, aus Jahren, die man selbst schaut, nach vorne
    const fm = fame(it), yf = it.y && T.nY > 6 ? T.yw[Math.floor(it.y / 5) * 5] || 0 : .3;
    score += fm * 3.4 + yf * 1.4 + (isNew(it) ? .7 : 0) + hype(it) * 1.2 - (fm < .3 && !reason && !isNew(it) ? 1.5 : 0);
    if (it.f && si.ms.some(m => st(m.id) === 'dismissed')) score -= 4;      // anderer Teil: gar kein Bock
    if (old && !reason) reason = it.id.length % 2 || fm < .5 ? null : 'Noch nicht gesehen – wär der jetzt was?';
    // schon gezeigt? Diese Sitzung → ganz nach hinten; in den letzten Tagen → deutlich weniger
    const rd = restDays(it);
    if (fySeen.has(it.id)) score -= 1000;
    else if (rd > 0) score -= 40 + rd / 3;                         // hat noch Pause: erst wieder, wenn sonst nichts mehr da ist
    else score -= Math.min(3, S.skip[it.id]?.[0] || 0) * 1.2;
    // etwas mischen, damit es sich jedes Mal anders anfühlt – aber der Geschmack entscheidet
    out.push({it, fm, old, nx, score: score + Math.random() * 2.2, reason});
  }
  out.sort((a,b) => b.score - a.score);
  // Abwechslung: dieselbe Regie / derselbe Star / dieselbe Genre-Mischung nicht ständig hintereinander
  const keyOf = it => { const pp = PPL.get(it.id); if (!pp) return [];
    return [...pp.d.map(q => 'd' + q), ...pp.c.map(q => 'c' + q)].filter(k => (P.pc[k]?.length || 0) >= 2 && P.pw[k] > 0) };
  const top = out.splice(0, 420), nOld = top.filter(r => r.old).slice(0, 90), nNew = top.filter(r => !r.old).slice(0, 170), hs = new Set([...nOld, ...nNew]);
  out.unshift(...top.filter(r => !hs.has(r)));
  const head = top.filter(r => hs.has(r)), used = {}, picked = [], mixOf = it => 'm' + [...(it.g || [])].sort().join();
  const same = it => { const g = it.g || []; return (used[mixOf(it)] || 0) * .7 + (g.length ? g.reduce((s, x) => s + (used['g' + x] || 0), 0) / g.length / (picked.length + 2) * 5 : 0) };
  let rare = 0, olds = 0, nxs = 0; const quota = r => (r.fm < .45 && (rare + 1) / (picked.length + 1) > .25 ? 5 : 0) + (r.old && (olds + 1) / (picked.length + 1) > .36 ? 5 : 0) + (r.nx && (nxs + 1) / (picked.length + 2) > .34 ? 12 : 0);      // höchstens etwa jeder vierte ist ein echter Geheimtipp, jeder dritte einer, den man schon als „Nicht gesehen“ kennt
  while (head.length){
    let bi = 0, bv = -Infinity;
    for (let i = 0; i < head.length; i++){ const v = head[i].score - (head[i].ks ||= keyOf(head[i].it)).reduce((s, k) => s + (used[k] || 0) * (k[0] === 'd' ? 3 : 1.5), 0) - same(head[i].it) - quota(head[i]); if (v > bv){ bv = v; bi = i } }
    const [r] = head.splice(bi, 1); picked.push(r); if (r.fm < .45) rare++; if (r.old) olds++; if (r.nx) nxs++; [...r.ks, mixOf(r.it), ...(r.it.g || []).map(g => 'g' + g)].forEach(k => used[k] = (used[k] || 0) + 1);
  }
  out.unshift(...picked);
  // nicht zwei Teile derselben Reihe direkt hintereinander
  const mixed = [], wait = [];
  for (const r of out){
    const last = mixed[mixed.length - 1]?.it ?? keep[keep.length - 1]?.it;
    if (r.it.f && last?.f === r.it.f) wait.push(r); else { mixed.push(r); if (wait.length && wait[0].it.f !== r.it.f) mixed.push(wait.shift()) }
  }
  fyRest = mixed.concat(wait);
  recs = keep.concat(fyRest.splice(0, 25));
  dirty = false;
}
/* Bewertungen kamen von woanders (Login, anderes Gerät)? Dann alles Bekannte aus dem fertigen Feed werfen – auch die sichtbare Karte.
   Was man gerade eben hier selbst angetippt hat, bleibt stehen. */
const BOOT = Date.now();
function fyPurge(){
  const ks = ratedKeys(true);
  const now = recs[fyIdx];                                // was gerade zu sehen ist, verschwindet nie von allein
  const ok = r => { const id = r.it.id, x = S.r[id], l = S.likes?.[id] || 0;
    return r === now || (x && !fyFree(id) && !(l > 0) ? Date.now() - (x.at || 0) < 2000 : l > 0 ? l > BOOT : !isRatedDup(r.it, ks)) };
  let n = 0;
  const cut = (list, idx) => { const l = list.filter(ok); n += list.length - l.length; return [l, list.slice(0, idx).filter(ok).length] };
  [recs, fyIdx] = cut(recs, fyIdx); fyRest = cut(fyRest, 0)[0];
  for (const o of Object.values(FYS)){ [o.recs, o.idx] = cut(o.recs || [], o.idx || 0); o.rest = cut(o.rest || [], 0)[0] }
  return n;
}
/* Unendlich weiter: hinten neue Karten anhängen */
function fyMore(){
  let n = 0; const ks = ratedKeys(true);
  if (fyRest.filter(r => r.score > -20).length < 40) fyFame();      // Neues wird knapp → nachladen
  while (n < 20 && fyRest.length){ const r = fyRest.shift(); if (fyFree(r.it.id) && !isRatedDup(r.it, ks) && !seriesInfo(r.it).earlierNo){ recs.push(r); n++ } }
  if (FYG.length && fyRest.length < 8) fyEnrichSoon(true);          // Filter an und fast durch → mehr davon holen
  if (!n && !fyRest.length && recs.length){ const keep = recs.length; buildRecs(keep) }   // alles durch → frisch mischen (gezeigte ganz hinten)
}
/* Die bekanntesten Filme und Serien überhaupt (meiste Stimmen bei TMDB). Lädt immer nur so viele Seiten nach, bis wieder genug Frisches da ist */
const fameIn = {}; let fameBusy = false;
async function fyFame(){
  const k = fyK; if (!S.key || fameBusy) return; fameBusy = true;
  try{
    await tmReady;
    const key = 'fame:' + k, fresh = () => { const ks = ratedKeys(true); let n = 0; for (const it of [...CATALOG, ...POOL.values()]) if (it.k === k && fame(it) >= .45 && !st(it.id) && fyFree(it.id) && !isRatedDup(it, ks) && !fySeen.has(it.id) && !(restDays(it) > 0)) n++; return n };
    let c = TM[key]?.at > Date.now() - 21 * 864e5 ? TM[key] : {at:Date.now(), p:0, list:[]}, added = 0;
    for (let i = 0; i < 4; i++){
      const todo = c.list.slice(fameIn[k] || 0).map(x => [x, knownTwin(x)]); fameIn[k] = c.list.length;      // erst alle vergleichen, dann eintragen: sonst wird das Verzeichnis jedes Mal neu gebaut
      for (const [x, ex] of todo){ if (ex){ ex.votes ??= x.votes; ex.va ??= x.va } else POOL.set(x.id, {...x}); added++ }
      if (c.end || c.p >= 90 || fresh() >= 120) break;
      const ps = await Promise.all(Array.from({length:8}, (_, j) => tmdb('/discover/' + k, {sort_by:'vote_count.desc', page:c.p + j + 1, ...(k === 'tv' ? {without_genres:'10763,10764,10767'} : {})}).catch(() => null)));
      if (ps.some(p => !p)) break;
      const have = new Set(c.list.map(x => x.id));
      c = {at:c.at, p:c.p + 8, end:ps.some(p => p.total_pages <= p.page), list:[...c.list, ...ps.flatMap(p => p.results || []).map(x => fromTmdb(x, k)).filter(x => x?.poster && !have.has(x.id) && have.add(x.id)).map(x => ({...x, p:x.p.slice(0, 400)}))]};
      TM[key] = c; saveTM();
    }
    if (added){ dirty = true; if (cur === 'fuerdich' && fyK === k) renderFY(true) }
  }catch{} finally{ fameBusy = false }
}
async function tmdbRecs(){
  if (!S.key) return;
  // Quellen: Lieblingsfilme, neueste 🔥, dazu wechselnde ältere 🔥; mit „Gut“ nur auffüllen
  const by = Object.entries(S.r).sort((a,b) => b[1].at - a[1].at), lv = by.filter(([id, r]) => r.s === 'loved' || (isFav(id) && WATCH(r.s))).sort((a,b) => !!isFav(b[0]) - !!isFav(a[0]));
  const src = [...lv.slice(0, 8), ...lv.slice(8).sort(() => Math.random() - .5).slice(0, 6)];
  src.push(...by.filter(([id, r]) => r.s === 'seen' && !isFav(id)).slice(0, Math.max(2, 8 - src.length)));
  let added = 0;
  await Promise.all(src.map(async ([id]) => {
    const it = item(id); if (!it) return;
    try{
      const key = 'r:'+id;
      let list = TM[key]?.at > Date.now()-3*864e5 ? TM[key].list : null;
      if (!list){
        const tid = await tmdbId(it); if (!tid) return;
        const j = await tmdb(`/${it.k==='tv'?'tv':'movie'}/${tid}/recommendations`);
        list = (j.results||[]).slice(0,12).map(x => fromTmdb(x, it.k)).filter(x => x && x.poster);
        TM[key] = {at:Date.now(), list}; saveTM();
      }
      for (const x of list){
        const ex = knownTwin(x) || (POOL.set(x.id, {...x, recFrom:[]}), POOL.get(x.id));
        ex.recFrom = [...new Set([...(ex.recFrom||[]), id])]; ex.votes ??= x.votes; ex.va ??= x.va; added++;
      }
    }catch{}
  }));
  if (added){ dirty = true; if (cur === 'fuerdich') renderFY(true) }
}
function fyCard(r, i){
  const it = primeIt(r.it), s = st(it.id);
  const fr = it.f ? `<span class="tag fr">${it.n ? 'Teil ' + it.n : esc(frName(it))}</span>` : '';      // die Reihe steht im Titel und im Film-Fenster, hier reicht der Teil
  const pu = knownPoster(it);
  return `<div class="fyc${it.p && it.a?.length && cachedDet(it) ? '' : ' wait'}" data-i="${i}" data-id="${esc(it.id)}"><div class="bg" ${pu && !pu.includes('image.tmdb.org') ? `style="background-image:url('${esc(pu)}')"` : ''}></div>
    <div class="in">
      ${(r.reason ??= recReason(r.it)) ? `<p class="reason"><svg viewBox="0 0 24 24"><path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/></svg><span>${esc(r.reason)}</span></p>` : ''}
      <div class="pwrap">${posterSlot(it)}</div>
      <div class="info">
        <h2 class="ttl" data-more="${esc(it.id)}">${esc(it.t)}</h2><div class="plogos">${provLogos(cachedDet(it), it)}</div>
        <div class="meta">${hype(it) > .4 ? '<span class="tag hot">🔥 Trend</span>' : isNew(it) ? '<span class="tag neu">Neu</span>' : ''}${fr}<span class="yr">${esc(it.y||'')}</span>${imHTML(imKnown(it, cachedDet(it)))}${[...(it.g||[])].sort((a,b) => FYG.includes(b) - FYG.includes(a)).slice(0,3).map(gTag).join('')}</div>
        <div class="cast">${it.a?.length ? 'Mit <b>'+it.a.slice(0,3).map(esc).join(', ')+'</b>' : ''}</div>
        <div class="plot" data-desc>${esc(it.p||'')}</div>
        <button class="more" data-desc aria-expanded="false">Mehr</button>
      </div>
    </div>
    <div class="side">
      <button class="b-like ${liked(it.id) ? 'on' : ''}" data-a="like" aria-label="Watchlist">${FYI.like}<span>Watchlist</span></button>
      <button class="b-com" data-a="com" aria-label="Kommentare">${FYI.com}<span>Kommentare</span></button>
      <button class="b-share" data-a="share" aria-label="Teilen">${FYI.share}<span>Teilen</span></button>
      <button class="b-no ${s==='dismissed'?'on':''}" data-a="no" aria-label="Kein Interesse">${ICON.dismissed}</button>
    </div></div>`;
}
/* „Für dich“ wie TikTok: immer nur die aktuelle Karte plus Nachbarn im Speicher (iPhone stürzt sonst bei vielen
   großen Bildern ab), Wischen folgt dem Finger, schneller Wisch = nächste Karte, endlos neue Titel. */
let fyIdx = 0, fyBusy = false, fyBusyT = 0;
const fyH = () => $('#fy').clientHeight || innerHeight;
function fyTabs(){
  const gb = $('#fygen'); if (gb){ 
    const pv = pvOf(FYG), gn = FYG.filter(t => !isPv(t)), max = gn.length || pv.length > 3 ? 2 : 3, img = pv.slice(0, max).map(id => PROVIDERS.find(p => p.id === id)).filter(Boolean).map(p => `<img src="${provLogo(p)}" alt="">`).join('');
    const h = (img ? `<i>${img}</i>` : '') + (gn.length ? `<span>${esc(fygName(gn[0]))}${gn.length > 1 ? ' +' + (gn.length - 1) : ''}</span>` : img ? (pv.length > max ? `<span>+${pv.length - max}</span>` : '') : '<span>Filter</span>');
    const b = gb.querySelector('b'); if (b.dataset.h !== h){ b.dataset.h = h; b.innerHTML = h }
    gb.classList.toggle('pv', !!img); gb.classList.toggle('pg', !!img && gn.length > 0); gb.setAttribute('aria-label', 'Filter' + (FYG.length ? ': ' + FYG.map(fygName).join(', ') : '')) }
  $$('#fytabs button').forEach(b => b.classList.toggle('on', b.dataset.k === fyK));
  const on = $('#fytabs button.on'), bar = $('#fytabs i');
  if (on && bar && on.offsetWidth){ bar.style.width = (on.offsetWidth * .38) + 'px'; bar.style.transform = `translateX(${on.offsetLeft + on.offsetWidth * .31}px)` }
}
function fySwitch(k, card){                                  // card = schon fertig rübergezogene Karte, bleibt einfach stehen
  if (k === fyK || (fyBusy && !card)) return fyTabs();
  FYS[fyK] = {recs, rest:fyRest, idx:fyIdx};
  fyK = k; S.fyK = k; save();
  const o = FYS[k]; recs = o?.recs || []; fyRest = o?.rest || []; fyIdx = o?.idx || 0;
  const box = $('#fy'); box.innerHTML = '';
  box.classList.remove('swl', 'swr'); if (card) box.append(card); else { void box.offsetWidth; box.classList.add(k === 'tv' ? 'swl' : 'swr') }
  renderFY(true); fyTabs(); fyEnrichSoon(); fyFame();
}
/* Den anderen Feed (Filme/Serien) schon mal zusammenstellen, ohne umzuschalten */
function fyPeek(k){
  if (FYS[k]?.recs?.length || k === fyK) return FYS[k];
  const was = [recs, fyRest, fyIdx, fyK, dirty];
  try{ fyK = k; recs = []; fyRest = []; fyIdx = 0; buildRecs(0); FYS[k] = {recs, rest:fyRest, idx:0} }finally{ [recs, fyRest, fyIdx, fyK, dirty] = was }
  return FYS[k];
}
$('#fytabs').onclick = e => { const b = e.target.closest('button[data-k]'); if (b) fySwitch(b.dataset.k) };
/* Genres oben rechts: mehrere wählbar (alle müssen passen). Neben den Grund-Genres gibt es Unter-Genres
   (Psychothriller, Heist, Zeitreise …) und alles, was man eintippt – das kommt als Stichwort von TMDB. */
// Merkt sich: 'Thriller' (Grund-Genre), 'kw:<TMDB-Stichwort-ID>:<Name>' oder 'pv:netflix' (Streaming-Anbieter, einer davon muss passen)
const isPv = t => t.startsWith('pv:'), pvOf = l => l.filter(isPv).map(t => t.slice(3)).sort();
// Streaming bleibt eingestellt, bis man es selbst ändert. Genres gelten nur, bis die App geschlossen wird
let FYG = Array.isArray(S.fyGs) ? S.fyGs.filter(isPv) : [];
const fygName = t => t.startsWith('kw:') ? t.split(':').slice(2).join(':') : isPv(t) ? PROVIDERS.find(p => p.id === t.slice(3))?.n || t.slice(3) : t;
/* Läuft der Titel bei einem der gewählten Anbieter? Was wir vom Titel selbst wissen, zählt zuerst, sonst die Liste von TMDB */
const PVH = {};
function pvMatch(it, sel){
  const j = JWMEM.get(it.id) || TM['jw:' + it.id], d = TM['d:' + it.id], x = [j, d].find(x => x?.provs && Date.now() - x.at < 7 * 864e5);
  return x ? x.provs.some(p => (p.t === 'abo' || p.t === 'gratis') && sel.includes(provId(p.n))) : !!PVH[it.k + sel.join()]?.has(it.id);
}
const fygMatch = it => { const pv = pvOf(FYG);
  return (!pv.length || pvMatch(it, pv)) && FYG.every(t => isPv(t) || (t.startsWith('kw:') ? (it.kw || []).includes(+t.split(':')[1]) : (it.g || []).includes(t))) };
// „Nur Thriller“: je mehr der Genres eines Titels gewählt sind, desto weiter vorne
const fygPure = it => { const g = it.g || [], base = FYG.filter(t => !t.startsWith('kw:') && !isPv(t)); if (!base.length || !g.length) return 0;
  return 3 * g.filter(x => base.includes(x)).length / g.length + (base.includes(g[0]) ? 1.5 : 0) };
const SUBG = [['Psychothriller','psychological thriller'],['Heist','heist'],['Serienkiller','serial killer'],['Slasher','slasher'],['Zombies','zombie'],
  ['Zeitreise','time travel'],['Dystopie','dystopia'],['Endzeit','post-apocalyptic future'],['Weltraum','space'],['Aliens','alien'],['Roboter & KI','artificial intelligence'],
  ['Cyberpunk','cyberpunk'],['Spionage','spy'],['Mafia','mafia'],['Gangster','gangster'],['Rache','revenge'],['Gefängnis','prison'],['Survival','survival'],
  ['Katastrophe','disaster'],['Monster','monster'],['Vampire','vampire'],['Geister','ghost'],['Hexen','witch'],['Kampfkunst','martial arts'],['Sport','sport'],
  ['Wahre Geschichte','based on true story'],['Biografie','biography'],['True Crime','true crime'],['Plot-Twist','twist ending'],['Coming of Age','coming of age'],
  ['Highschool','high school'],['Romcom','romantic comedy'],['Schwarzer Humor','dark comedy'],['Satire','satire'],['Mockumentary','mockumentary'],
  ['Anime','anime'],['Weihnachten','christmas'],['Roadtrip','road trip'],['Musik','music'],['Gerichtsdrama','courtroom'],['Mittelalter','medieval'],
  ['Zweiter Weltkrieg','world war ii'],['Superkräfte','superhero'],['Nostalgie 80er','1980s'],['Wohlfühlfilm','feel-good']];
const TMDB_GID = {movie:{Action:28,Abenteuer:12,Animation:16,'Komödie':35,Krimi:80,Doku:99,Drama:18,Familie:10751,Fantasy:14,Historie:36,Horror:27,Musical:10402,Mystery:9648,Romantik:10749,'Sci-Fi':878,Thriller:53,Krieg:10752,Western:37},
  tv:{Action:10759,Abenteuer:10759,Animation:16,'Komödie':35,Krimi:80,Doku:99,Drama:18,Familie:10751,Fantasy:10765,'Sci-Fi':10765,Mystery:9648,Krieg:10768,Western:37}};
/* TMDB-Stichwort zu einem Begriff (gecacht) */
async function tmdbKeyword(term){
  const k = 'kwq:' + norm(term); if (TM[k] !== undefined) return TM[k];
  const j = await tmdb('/search/keyword', {query:term});
  const l = j.results || [], nt = norm(term);
  const hit = l.find(x => norm(x.name) === nt) || l.find(x => norm(x.name).startsWith(nt)) || l[0] || null;
  TM[k] = hit ? {id:hit.id, name:hit.name} : null; saveTM();
  return TM[k];
}
/* Passende Titel von TMDB holen (Genres + Stichwörter, nach Beliebtheit) und für die Genre-Suche markieren */
const catFind = x => CATALOG.find(c => c.k === x.k && Math.abs((c.y||0) - (x.y||0)) <= 1 && (norm(c.o) === norm(x.o) || norm(c.t) === norm(x.t)));
/* Unsere Anbieter → deren Nummern bei TMDB in Deutschland (mit Werbe-Varianten, ohne Kanäle) */
async function pvIds(kind, sel){
  const key = 'pvid:' + kind;
  if (!(TM[key]?.at > Date.now() - 14 * 864e5)){
    const m = {};
    for (const p of (await tmdb('/watch/providers/' + kind, {watch_region:'DE'})).results || []){ const k = !/channel|presents/i.test(p.provider_name) && provId(p.provider_name); if (k) (m[k] ||= []).push(p.provider_id) }
    TM[key] = {at:Date.now(), m}; saveTM();
  }
  return sel.flatMap(k => TM[key].m[k] || []);
}
/* pages = so viele Seiten sollen da sein. Schon geladene bleiben, nur die fehlenden kommen dazu */
async function tmdbDiscover(kind, tokens, pages = 3){
  if (!S.key) return [];
  const pv = pvOf(tokens); tokens = tokens.filter(t => !isPv(t));
  const gids = [...new Set(tokens.filter(t => !t.startsWith('kw:')).map(t => TMDB_GID[kind][t]).filter(Boolean))];
  const kws = tokens.filter(t => t.startsWith('kw:')).map(t => +t.split(':')[1]);
  if (!gids.length && !kws.length && !pv.length) return [];
  const pids = pv.length ? await pvIds(kind, pv) : [];
  if (pv.length && !pids.length) return [];
  const key = 'disc:' + kind + ':' + gids.join(',') + ':' + kws.join(',') + (pv.length ? ':' + pv.join(',') : '');
  let c = TM[key]?.at > Date.now() - 2 * 864e5 ? TM[key] : null;
  const have = c ? c.p || 3 : 0;
  if (have < pages && !c?.end){
    const ps = await Promise.all(Array.from({length:pages - have}, (_, i) => tmdb('/discover/' + kind, {sort_by:'popularity.desc', 'vote_count.gte':kind === 'tv' ? 30 : 60, page:have + i + 1, ...(gids.length ? {with_genres:gids.join(',')} : {}), ...(kws.length ? {with_keywords:kws.join(',')} : {}),
      ...(pids.length ? {watch_region:'DE', with_watch_providers:pids.join('|'), with_watch_monetization_types:'flatrate|free|ads'} : {})}).catch(() => null)));
    if (ps.every(p => !p)) throw new Error('TMDB');
    const add = ps.flatMap(p => p?.results || []).map(x => fromTmdb(x, kind)).filter(x => x && x.poster), ids = new Set((c?.list || []).map(x => x.id));
    c = {at:c?.at || Date.now(), p:pages, end:ps.some(p => p && p.total_pages <= p.page), list:[...(c?.list || []), ...add.filter(x => !ids.has(x.id) && ids.add(x.id))]};
    if (ps.every(Boolean)){ TM[key] = c; saveTM() }                  // nur vollständige Listen merken
  }
  const list = c?.list || [];
  const out = [];
  for (const x of list){
    const ex = catFind(x) || item(x.id) || (POOL.set(x.id, {...x}), POOL.get(x.id));
    if (kws.length) ex.kw = [...new Set([...(ex.kw || []), ...kws])];
    if (pv.length) (PVH[kind + pv.join()] ||= new Set()).add(ex.id);
    out.push(ex);
  }
  out.end = !!c?.end;
  return out;
}
/* Lädt passende Titel für den Filter: so viele Seiten, bis genug Neues dabei ist. „more“ = der Feed geht zu Ende, also tiefer graben */
let fyDeep = {};                                          // pro Filter: wie viele Seiten schon da sind, end = mehr gibt es nicht
const fyKey = () => fyK + '|' + FYG.join('|');
async function fyEnrich(more){
  if (!FYG.length) return [];
  const k = fyK, g = [...FYG], id = fyKey(), D = fyDeep[id] ||= {p:0, end:false};
  if (more && (D.end || D.busy)) return [];
  D.busy = true;
  try{
    const was = new Set(recs.map(r => r.it.id)), ks = ratedKeys(true); let l = [];
    if (more || !D.p) D.p += D.p ? 4 : 3;
    for (;;){
      l = await tmdbDiscover(k, g, D.p); D.end = l.end !== false || D.p >= 60;
      if (D.end || id !== fyKey() || l.filter(x => !was.has(x.id) && fyFree(x.id) && !isRatedDup(x, ks)).length >= 12) return l;
      D.p += 4;
    }
  }catch{ D.p = Math.max(0, D.p - 4); return [] } finally{ D.busy = false }
}
const fyEnrichSoon = more => { if (!FYG.length || (more && (fyDeep[fyKey()]?.end || fyDeep[fyKey()]?.busy))) return; const id = fyKey();
  fyEnrich(more).then(l => { if (cur === 'fuerdich' && id === fyKey() && (l.length || !recs.length)){ dirty = true; renderFY(true) } }) };
function fySetGenres(list){
  const nl = [...new Set(list)];
  if (nl.join('|') === FYG.join('|')) return;
  FYG = nl; S.fyGs = nl.filter(isPv); save();
  for (const k in FYS) delete FYS[k];
  reloadView($('#v-fuerdich'), async () => {
    let late = false; const id = fyKey(), e = fyEnrich();
    await Promise.race([e, new Promise(r => setTimeout(() => { late = true; r() }, 3000))]);
    if (late) e.then(() => { if (cur === 'fuerdich' && id === fyKey()){ dirty = true; renderFY(true) } });      // Netz war langsam → nachreichen
    recs = []; fyRest = []; fyIdx = 0; renderFY(); fyTabs(); return recs.slice(0, 2).map(r => r.it);
  });
}
const fyGenres = () => {
  const n = {};
  for (const it of [...CATALOG, ...POOL.values()]) if ((it.k === 'tv' ? 'tv' : 'movie') === fyK && fyFree(it.id)) (it.g||[]).forEach(g => n[g] = (n[g]||0) + 1);
  return GENRES.filter(g => n[g] >= 3 || TMDB_GID[fyK][g]).concat(Object.keys(n).filter(g => !GENRES.includes(g) && n[g] >= 8));
};
let fygSel = [], fygBusy = '';
const fygOn = t => fygSel.includes(t) || (t.startsWith('sub:') && fygSel.some(x => x.startsWith('kw:') && norm(fygName(x)) === norm(t.split(':')[2])));
const fygChip = (t, lab) => `<button class="fchip gch ${fygOn(t) ? 'on' : ''}" data-pick="${esc(t)}" style="--gc:${gCol(fygName(t))}">${esc(lab || fygName(t))}</button>`;
/* Die eigenen Abos zusammen in einer Bubble: 2 nebeneinander, 3 als Dreieck, 4 als Quadrat, ab 5 im Ring */
function pvBubble(l){
  const n = l.length, r = [0, 0, 14.5, 15.5, 17, 18.5][n] || 20, sz = [0, 0, 27, 25, 22, 19][n] || 2 * r * Math.sin(Math.PI / n) - 2, a0 = n === 2 ? 180 : n === 4 ? -135 : -90;
  return l.map((p, i) => { const a = (a0 + 360 / n * i) * Math.PI / 180;
    return `<img src="${provLogo(p)}" alt="" style="width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;left:${(33 + Math.cos(a) * r - sz / 2).toFixed(1)}px;top:${(33 + Math.sin(a) * r - sz / 2).toFixed(1)}px">` }).join('');
}
/* Streaming im Filter: ein Kreis mit den Logos der eigenen Abos wählt alle auf einmal, daneben jeder Anbieter einzeln */
function pvRow(hit){
  if (!S.key) return '';
  const mine = (S.profile.subs || []).map(id => PROVIDERS.find(p => p.id === id)).filter(Boolean), on = p => fygSel.includes('pv:' + p.id), n = mine.length;
  const list = [...mine, ...PROVIDERS.filter(p => !mine.includes(p))].filter(p => hit(p.n)), all = n > 1 && list.length === PROVIDERS.length;
  if (!list.length) return '';
  return `<h5 class="gsec">Streaming</h5><div class="pvrow">${all ? `<button class="pvall ${mine.every(on) ? 'on' : ''}" data-pick="pv:*" aria-pressed="${mine.every(on)}" aria-label="Alle deine Abos: ${esc(mine.map(p => p.n).join(', '))}" title="Alle deine Abos">${pvBubble(mine)}</button><i></i>` : ''}${
    list.map(p => `<button class="pvb ${on(p) ? 'on' : ''}" data-pick="pv:${p.id}" aria-pressed="${on(p)}" aria-label="${esc(p.n)}" title="${esc(p.n)}"><img src="${provLogo(p)}" alt=""></button>`).join('')}</div>`;
}
$('#fygen').onclick = () => {
  fygSel = [...FYG];
  openFloat({title:'Worauf hast du Bock?', search:true, placeholder:'Genre oder Anbieter suchen',
    render(q, later){
      const nq = norm(q), hit = l => !nq || norm(l).includes(nq);
      const base = fyGenres().filter(hit), sub = S.key && nq ? SUBG.filter(([l, en]) => hit(l) || hit(en)) : [];
      const extra = nq ? [] : fygSel.filter(t => t.startsWith('kw:'));      // gewählte Unter-Genres immer sichtbar
      const pvs = pvRow(hit);
      const html = (more) => `${pvs}
        ${base.length ? `<h5 class="gsec">Genres</h5><div class="fchips gpick">${base.map(g => fygChip(g)).join('')}</div>` : ''}
        ${extra.length ? `<h5 class="gsec">Deine Auswahl</h5><div class="fchips gpick">${extra.map(t => fygChip(t)).join('')}</div>` : ''}
        ${sub.length ? `<h5 class="gsec">Passt dazu</h5><div class="fchips gpick">${sub.map(([l, en]) => fygChip('sub:' + en + ':' + l, l)).join('')}</div>` : ''}
        ${more || ''}${!base.length && !sub.length && !more && !pvs ? `<p class="hint">${S.key ? 'Suche …' : 'Nichts gefunden.'}</p>` : ''}`;
      if (nq && S.key && q.trim().length >= 3) tmdb('/search/keyword', {query:q.trim()}).then(j => {
        const l = (j.results || []).slice(0, 12);
        later(html(l.length ? `<h5 class="gsec">Passt zu „${esc(q.trim())}“</h5><div class="fchips gpick">${l.map(k => fygChip('kw:' + k.id + ':' + k.name)).join('')}</div>` : (!base.length && !sub.length && !pvs ? '<p class="hint">Nichts gefunden – probier es auf Englisch (z. B. „heist“).</p>' : '')));
      }).catch(() => {});
      return html('');
    },
    ok: () => fygSel.length > 0 || fygSel.join('|') !== FYG.join('|'),
    done(){ closeFloat(); fySetGenres(fygSel) },
    async pick(t){
      if (fygBusy) return;
      if (t === 'pv:*'){                               // alle eigenen Abos an oder aus
        const my = S.profile.subs.map(x => 'pv:' + x), all = my.every(x => fygSel.includes(x));
        fygSel = fygSel.filter(x => !my.includes(x)); if (!all) fygSel.push(...my);
      } else if (t.startsWith('sub:')){                // Unter-Genre → passendes TMDB-Stichwort suchen
        const [, en, lab] = t.split(':'), have = fygSel.find(x => x.startsWith('kw:') && norm(fygName(x)) === norm(lab));
        if (have){ fygSel = fygSel.filter(x => x !== have) }
        else { fygBusy = t; try{ const k = await tmdbKeyword(en); if (k) fygSel.push('kw:' + k.id + ':' + lab); else toast('Dazu gibt es gerade nichts') }catch{ toast('TMDB antwortet gerade nicht') } fygBusy = '' }
      } else fygSel = fygSel.includes(t) ? fygSel.filter(x => x !== t) : [...fygSel, t];
      const sc = $('#fltb').scrollTop, sl = $('#fltb .pvrow')?.scrollLeft || 0; fltDraw($('#fltq').value); $('#fltb').scrollTop = sc; if (sl && $('#fltb .pvrow')) $('#fltb .pvrow').scrollLeft = sl;
    }});
};
$('#fy').addEventListener('click', e => { if (e.target.closest('[data-fyg-all]')) fySetGenres([]) });
function renderFY(keepPos){
  setTimeout(seriesSoon, 4000);
  const box = $('#fy');
  fyTabs();
  const w = Object.values(S.r).filter(r => WATCH(r.s)).length;
  if (w < UNLOCK){
    recs = [];
    box.innerHTML = `<div class="lock"><div class="ring">${w}/${UNLOCK}</div><h3>Erst ein bisschen swipen</h3><p>Markiere mindestens ${UNLOCK} Filme oder Serien als gesehen, dann wissen wir, was dir gefällt.</p><a class="btn" href="#entdecken" style="display:grid;place-items:center;text-decoration:none">Filme bewerten</a></div>`;
    return;
  }
  if (!keepPos || !recs.length){ fyIdx = 0; buildRecs(0) }
  else if (dirty) buildRecs(Math.min(recs.length, fyIdx + 3));
  if (!recs.length){ const pv = pvOf(FYG), gn = FYG.filter(t => !isPv(t)).map(fygName).join(' + '), what = fyK === 'tv' ? 'Serien' : 'Filme';
    box.innerHTML = FYG.length && fyDeep[fyKey()]?.busy ? `<div class="lock"><p>Suche passende ${what} …</p></div>` : FYG.length
      ? `<div class="lock"><h3>Keine ${gn ? esc(gn) + '-' : ''}${what}${pv.length ? (pv.length < 3 ? ' bei ' + esc(pv.map(x => fygName('pv:' + x)).join(' oder ')) : ' bei diesen Anbietern') : ''} mehr übrig</h3><p>Wähl oben etwas anderes oder schau bei ${fyK === 'tv' ? 'Filme' : 'Serien'} vorbei.</p><button class="btn" data-fyg-all>Filter zurücksetzen</button></div>`
      : `<div class="lock"><h3>Keine ${fyK === 'tv' ? 'Serien' : 'Filme'} mehr übrig</h3><p>Du kennst schon alles! Schau bei ${fyK === 'tv' ? 'Filme' : 'Serien'} vorbei oder such gezielt.</p></div>`; return }
  fyIdx = Math.max(0, Math.min(fyIdx, recs.length - 1));
  if (!box.querySelector('.fyc')) box.innerHTML = '';
  fySync(true);
}
/* Solange Besetzung und Beschreibung noch laden, ist ihr Platz freigehalten (style.css: .wait). Danach ist jede Zeile nur so hoch wie ihr Inhalt */
function fyMount(el){
  const it = item(el.dataset.id); if (it) fitTitle(el, cachedDet(it));
  if (it) softBg(el, knownPoster(it));
  fillPosters(el); fyLong(el); fyStates(el);
  if (!it) return;
  details(it).then(d => {
    if (!el.isConnected) return;
    setLogos(el.querySelector('.plogos'), d, it);
    if (it.a?.length) el.querySelector('.cast').innerHTML = 'Mit <b>'+it.a.slice(0,3).map(esc).join(', ')+'</b>';
    el.querySelector('.plot').textContent = plotOf(it);
    el.classList.remove('wait'); fyLong(el); freshPoster(el, it, true);
    return imdbNote(it, d).then(v => { if (!v || !el.isConnected || el.querySelector('.meta .imdb')) return; el.querySelector('.meta .yr').insertAdjacentHTML('afterend', imHTML(v)); fitMeta(el) });
  }).catch(() => { if (!el.classList.contains('wait')) return; el.querySelector('.plot').textContent = plotOf(it); el.classList.remove('wait'); fyLong(el) });
}
function fyStates(el){ const id = el.dataset.id, s = st(id);
  const m = el.querySelector('.meta'), h = NUM[s] ? `<span class="fyr">${pkn(NUM[s])}</span>` : '', o = m?.querySelector('.fyr');
  if (m && (o?.outerHTML || '') !== h){ o?.remove(); m.insertAdjacentHTML('afterbegin', h); fitMeta(el) }
  el.querySelector('.b-like')?.classList.toggle('on', liked(id));
  el.querySelector('.b-no')?.classList.toggle('on', s === 'dismissed') }
/* Nur Karten von fyIdx-1 bis fyIdx+3 existieren wirklich. Gebraucht werden sofort nur die sichtbare und die nächste, der Rest kommt einzeln in ruhigen Momenten dazu */
let fyTouch = false, fyDy = 0, fyFillT = 0;                 // Finger liegt auf · Versatz der Karten in px
const fyEl = i => $(`#fy .fyc[data-i="${i}"]`);
function fyAdd(i){
  const r = recs[i], old = fyEl(i); if (!r || old?.dataset.id === r.it.id) return; old?.remove();
  const box = $('#fy'); box.insertAdjacentHTML('beforeend', fyCard(r, i)); const el = box.lastElementChild;
  el.style.transition = 'none'; el.style.transform = `translate3d(0,${(i - fyIdx) * fyH() + fyDy}px,0)`; fyMount(el);
}
function fyFill(){
  clearTimeout(fyFillT);
  const i = [0, 1, -1, 2, 3].map(d => fyIdx + d).find(i => i >= 0 && i < recs.length && fyEl(i)?.dataset.id !== recs[i].it.id); if (i === undefined || !recs.length) return;
  if ((fyTouch || fyBusy) && Math.abs(i - fyIdx) > 1){ fyFillT = setTimeout(fyFill, 120); return }
  fyAdd(i); fyFillT = setTimeout(fyFill, 60);
}
function fySync(upd){
  const box = $('#fy');
  if (fyIdx >= recs.length - 6) fyMore();
  box.querySelectorAll('.fyc').forEach(el => {
    const i = +el.dataset.i;
    if (i < fyIdx - 1 || i > fyIdx + 3 || recs[i]?.it.id !== el.dataset.id) el.remove(); else if (upd) fyStates(el);
  });
  fyAdd(fyIdx); if (upd) fyAdd(fyIdx + 1);
  if (!fyTouch) fyLayout(0, false);
  fyFillT = setTimeout(fyFill, 60);
  const r = recs[fyIdx]; if (r){ fySeen.add(r.it.id); (S.fyAt ||= {})[fyK] = r.it.id; markShown(r.it, 'f') }
  whenCalm('ahead', () => {                                 // Vorladen erst, wenn man kurz auf einer Karte bleibt
    const c = recs[fyIdx]; if (c) warmXL(c.it);
    warmPosters(recs.slice(fyIdx + 4, fyIdx + 8).map(x => x.it), true);
    recs.slice(fyIdx + 4, fyIdx + 8).forEach(x => details(x.it).then(() => fyOrder(x)).catch(() => {}));   // Beschreibung & Anbieter vorladen
  }, 250);
}
function fyLayout(dy, anim, ms = 300){
  const h = fyH(); fyDy = dy;
  $('#fy').querySelectorAll('.fyc').forEach(el => {
    const p = +el.dataset.i - fyIdx;
    el.style.transition = anim ? `transform ${ms}ms cubic-bezier(.22,.8,.28,1)` : 'none';
    el.style.transform = `translate3d(0,${p * h + dy}px,0)`;
  });
}
/* „Mehr“ nur zeigen, wenn die Beschreibung wirklich abgeschnitten ist */
function fyLong(card){
  const p = card.querySelector('.plot'), b = card.querySelector('.more');
  if (p && b && p.clientHeight && !card.classList.contains('dopen')) b.hidden = p.scrollHeight <= p.clientHeight + 2;
}
/* Beschreibung auf/zu: der Text wächst nach oben über das Poster. Was er höher wird, zieht der negative Abstand wieder ab –
   dadurch bleibt das Poster genau gleich groß. desc = Zustand, dopen = ganzer Text sichtbar (beim Zuklappen bis zum Schluss) */
function fyDesc(card, on){
  const p = card.querySelector('.plot'), info = card.querySelector('.info'), b = card.querySelector('.more');
  if (!p || on === card.classList.contains('desc')) return; if (on) fyLook.add(card.dataset.id);
  const open = card.classList.contains('dopen'), h0 = p.getBoundingClientRect().height;
  if (!open){
    if (p.scrollHeight <= p.clientHeight + 2) return;            // schon alles zu sehen
    card.dh = h0; card.dmax = h0 + card.querySelector('.pwrap').clientHeight * .75;
  }
  const base = card.dh;
  card.danim?.forEach(a => a.cancel());
  card.classList.toggle('desc', on); card.classList.add('dopen');
  b.textContent = on ? 'Weniger' : 'Mehr'; b.setAttribute('aria-expanded', on);
  p.style.height = 'auto';
  const full = p.scrollHeight, h1 = on ? Math.min(full, card.dmax) : base;
  p.style.height = h1 + 'px'; info.style.marginTop = base - h1 + 'px';
  p.classList.toggle('long', on && full > h1 + 2);
  if (!on) p.scrollTop = 0;
  const o = {duration:380, easing:'cubic-bezier(.3,.8,.25,1)'};
  const a = p.animate([{height:h0 + 'px'}, {height:h1 + 'px'}], o);
  card.danim = [a, info.animate([{marginTop:base - h0 + 'px'}, {marginTop:base - h1 + 'px'}], o)];
  if (!on) a.onfinish = () => { card.classList.remove('dopen'); p.style.height = info.style.marginTop = '' };
}
new ResizeObserver(() => $$('#fy .fyc').forEach(c => { fyLong(c); fitMeta(c) })).observe($('#fy'));
/* Ein paar Mal weggewischt oder „Kein Interesse“ → was danach kommt, wird gleich neu sortiert (die nächsten zwei Karten stehen schon) */
let fyNo = 0;
function fyRemix(){
  fyNo = 0; dirty = true;
  whenCalm('mix', () => { if (cur === 'fuerdich' && dirty && recs.length && !fyBusy && !fyTouch){ buildRecs(Math.min(recs.length, fyIdx + 4)); fySync(true) } }, 1000);      // neu mischen dauert: nur wenn man gerade nicht wischt
}
/* Eine Karte weiter. Läuft die vorige Bewegung noch, geht es direkt von dort weiter – man kann also so schnell wischen, wie man will */
function fyGo(dir, ms = 300){
  const n = fyIdx + dir;
  if (n < 0 || n >= recs.length){ fySettle(260); return false }
  $$('#fy .fyc.desc').forEach(c => fyDesc(c, false));
  const a = recs[fyIdx]?.it, b = recs[n]?.it;
  if (a) fySeen.add(a.id);
  if (dir > 0 && a && skipIt(a) && ++fyNo >= 3) fyRemix(); else if (dir < 0 && b) unskip(b.id);
  if (!fyEl(n)){ fyAdd(n); void fyEl(n)?.offsetWidth }
  fyIdx = n; if (fyIdx >= recs.length - 6) fyMore();
  fySettle(ms); return true;
}
function fySettle(ms){                                      // an den Platz gleiten, danach aufräumen
  fyBusy = true; fyLayout(0, true, ms); clearTimeout(fyFillT); fyFillT = setTimeout(fyFill, 120);
  clearTimeout(fyBusyT); fyBusyT = setTimeout(() => { fyBusy = false; fySync() }, ms + 20);
}
/* Like (auch per Doppeltipp wie bei TikTok), Kommentare & Teilen (Freunde kommen später), Merken, Nö */
const FYI = {
  like:'<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z"/></svg>',
  com:'<svg viewBox="0 0 24 24"><path d="M20 12.5c0 4-3.6 7-8 7-1.3 0-2.5-.2-3.6-.7L4 20l1.2-3.6A6.6 6.6 0 0 1 4 12.5c0-4 3.6-7 8-7s8 3 8 7z"/></svg>',
  share:'<svg viewBox="0 0 24 24"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/></svg>'
};
const liked = id => (S.likes?.[id] || 0) > 0;
function setLike(it, on){
  S.likes ||= {};
  if (on && !CAT.has(it.id) && !S.items[it.id]) S.items[it.id] = slim(it);
  S.likes[it.id] = on ? Date.now() : -Date.now();          // negativ = wieder entliked (damit es auf anderen Geräten auch weg ist)
  save(); dirty = true;
}
function heartPop(card, x, y){
  const r = card.getBoundingClientRect(), h = document.createElement('i');
  h.className = 'bigheart'; h.innerHTML = FYI.like;
  h.style.left = (x - r.left) + 'px'; h.style.top = (y - r.top) + 'px'; h.style.setProperty('--rot', (Math.random() * 30 - 15) + 'deg');
  card.appendChild(h); setTimeout(() => h.remove(), 900);
}
let fyTap = {t:0, id:''};
$('#fy').addEventListener('click', e => {
  const m = e.target.closest('[data-more]'); if (m) return openDetail(item(m.dataset.more), fyPic(m.dataset.more));
  const card = e.target.closest('.fyc'); if (!card) return;
  const it = item(card.dataset.id); if (!it) return;
  const b = e.target.closest('.side button');
  // Beschreibung auf/zu (offen: Tipp daneben schließt wieder)
  if (!b && e.target.closest('[data-desc]')){ fyTap = {t:0, id:''}; return fyDesc(card, !card.classList.contains('desc')) }
  if (!b && card.classList.contains('desc') && !e.target.closest('a,button')){ fyTap = {t:0, id:''}; return fyDesc(card, false) }
  if (!b){
    if (e.target.closest('a,button')) return;
    const now = performance.now();
    if (fyTap.id === it.id && now - fyTap.t < 320){ fyTap.t = 0; if (!liked(it.id)){ setLike(it, true); setTimeout(() => { if (liked(it.id) && card.isConnected && cur === 'fuerdich') flyCard(card, it) }, 420) } buzz(); fyStates(card); heartPop(card, e.clientX, e.clientY); const lb = card.querySelector('.b-like'); lb.classList.remove('pop'); void lb.offsetWidth; lb.classList.add('pop') }
    else {
      fyTap = {t:now, id:it.id};
      // Einmal aufs Poster → Fenster zum Ansehen & Bewerten (kurz warten, es könnte ein Doppeltipp für die Watchlist sein)
      if (e.target.closest('.pwrap .poster, .pwrap .ph')) setTimeout(() => { if (fyTap.t === now && cur === 'fuerdich' && !fyBusy && !detIt && recs[fyIdx]?.it.id === it.id) openDetail(it, fyPic(it.id)) }, 330);
    }
    return;
  }
  const act = b.dataset.a;
  if (act === 'like'){ const on = !liked(it.id); setLike(it, on); fyStates(card); if (on){ b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); buzz(); setTimeout(() => { if (liked(it.id) && card.isConnected && cur === 'fuerdich') flyCard(card, it) }, 160) } return }
  if (act === 'com') return toast('Kommentare kommen bald – dann könnt ihr euch über Filme austauschen 💬');
  if (act === 'share') return shareSheet(it, card);
  if (act !== 'no') return;
  const s = 'dismissed', now = st(it.id) === s ? null : s;
  if (now) card._was = S.r[it.id]?.s; setStatus(it, now || (card._was === 'notseen' ? 'notseen' : null)); fyStates(card); if (now) fyRemix();
  if (now === 'dismissed' && +card.dataset.i === fyIdx) setTimeout(() => { if (+card.dataset.i === fyIdx) fyGo(1) }, 280);
  dirty = true;
});
/* Teilen-Menü wie bei TikTok: unten fährt eine Leiste hoch. Erst mal: Link kopieren & „Schon geschaut“ */
const SH_ICON = {link:'<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>',
  seen:'<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>'};
const shBox = document.createElement('div');
shBox.id = 'shs'; shBox.className = 'shs'; shBox.hidden = true;
shBox.innerHTML = '<div class="shp"><div class="grab"></div><div id="shc"></div></div>';
document.body.append(shBox);
let SH = null;
function shClose(){
  if (shBox.hidden) return; shBox.classList.remove('on'); SH = null;
  setTimeout(() => { if (!SH) shBox.hidden = true }, 280);
}
function shareSheet(it, card){
  SH = {it, card};
  const s = st(it.id), was = WATCH(s);
  $('#shc').innerHTML = `<p class="sht">Teilen</p>
    <div class="shrow">
      <button data-sh="link"><i class="shi sh-link">${SH_ICON.link}</i><span>Link kopieren</span></button>
      <button data-sh="seen"><i class="shi sh-seen">${SH_ICON.seen}</i><span>${was ? 'Bewertung ändern' : 'Schon geschaut'}</span></button>
    </div>
    <button class="shx" data-sh="x">Abbrechen</button>`;
  shBox.hidden = false; void shBox.offsetWidth; shBox.classList.add('on');
}
function shRate(){
  const {it} = SH, s = st(it.id);
  $('#shc').innerHTML = `<p class="sht">Wie fandest du „${esc(it.t)}“?</p>
    <div class="shrate">${RATE5.map(k => `<button data-sr="${k}" class="r-${k} ${s === k ? 'on' : ''}" aria-label="${NUM[k]} von 5, ${LABEL[k]}">${ICON[k]}</button>`).join('')}</div>
    <button class="shx" data-sh="x">Abbrechen</button>`;
}
/* Bei „Für dich“ bewertet → die Karte bleibt einfach stehen und zeigt die Popcorns; weiter geht es erst, wenn man selbst wischt */
function fyRated(it, s, card, fly){
  dirty = true; fyStates(card);
  setTimeout(() => { if (fly) fly.then(() => afterRate(it, s)); else afterRate(it, s) }, 320);
}
shBox.addEventListener('click', e => {
  if (e.target === shBox) return shClose();
  if (e.target.closest('a.shpv')) return setTimeout(shClose, 150);
  const b = e.target.closest('button'); if (!b || !SH) return;
  const {it, card} = SH;
  if (b.dataset.sh === 'x') return shClose();
  if (b.dataset.sh === 'link'){
    const url = location.origin + location.pathname, text = `Schau mal „${it.t}“${it.y ? ' (' + it.y + ')' : ''} – gefunden mit FilmSwipe 🍿 ${url}`;
    (navigator.clipboard?.writeText(text) || Promise.reject()).then(() => toast('Link kopiert ✓'), () => toast('Kopieren ging nicht'));
    return shClose();
  }
  if (b.dataset.sh === 'seen') return shRate();
  if (b.dataset.sr){
    const sr = b.dataset.sr; burst(b, sr); shClose();
    const fresh = isFresh(it, sr), from = fresh && posterBox(card.querySelector('.pwrap'), it);
    setStatus(it, sr, fresh);
    fyRated(it, sr, card, fresh && flySeen(it, sr, from));
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') shClose() });
/* Wischen mit dem Finger (Handy) */
let fyAside = null;
{
  const fy = $('#fy'); let down = false, drag = false, x0 = 0, y0 = 0, dy = 0, y1 = 0, base = 0, pid = null, hist = [], noClick = false;
  fy.addEventListener('pointerdown', e => {
    if (down || e.button > 0 || !fy.querySelector('.fyc')) return;
    const pl = e.target.closest('.fyc.desc .plot'); if (pl && pl.scrollHeight > pl.clientHeight + 2) return;
    down = fyTouch = true; drag = false; x0 = e.clientX; y0 = e.clientY; dy = base = 0; pid = e.pointerId; hist = [[e.timeStamp, e.clientY]];
    if (fyBusy){                                            // Karte gleitet noch → genau da festhalten
      const c = fyEl(fyIdx), m = c && new DOMMatrixReadOnly(getComputedStyle(c).transform); base = m ? m.m42 : 0;
      clearTimeout(fyBusyT); fyBusy = false; fyLayout(base, false); if (Math.abs(base) > 12){ noClick = true }
    }
  });
  const side = fyAside = () => { if (!down || drag) return; down = fyTouch = false; if (base) fySettle(200) };      // geht zur Seite → übernimmt das Rüberziehen (pager)
  fy.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== pid) return;
    const ddy = e.clientY - y0, ddx = e.clientX - x0;
    if (!drag){
      if (Math.abs(ddy) < 8){ if (Math.abs(ddx) > 14) side(); return }
      if (Math.abs(ddx) > Math.abs(ddy)) return side();
      drag = true; y1 = e.clientY;                         // ab hier folgt die Karte, ohne die ersten Pixel nachzuholen
      try{ fy.setPointerCapture(pid) }catch{}
    }
    dy = Math.max(-fyH(), Math.min(fyH(), base + e.clientY - y1));
    if ((dy < 0 && fyIdx >= recs.length - 1) || (dy > 0 && fyIdx <= 0)) dy *= .3;    // Gummiband am Anfang/Ende
    hist.push([e.timeStamp, e.clientY]); while (hist.length > 2 && e.timeStamp - hist[0][0] > 90) hist.shift();
    fyLayout(dy, false);
  });
  const end = e => {
    if (!down || e.pointerId !== pid) return;
    down = fyTouch = false;
    if (noClick) setTimeout(() => noClick = false, 80);
    if (!drag){ if (base) fySettle(220); else if (!fyBusy) fySync(); return }
    drag = false; noClick = true; setTimeout(() => noClick = false, 80);
    /* Tempo der letzten Zehntelsekunde entscheidet zuerst: Ein kurzer, schneller Schubs reicht. Je schneller der Finger, desto schneller gleitet die Karte */
    const [ta, ya] = hist[0], v = e.type === 'pointerup' && e.timeStamp - hist.at(-1)[0] < 90 ? (e.clientY - ya) / Math.max(8, e.timeStamp - ta) : 0, h = fyH();   // v in px/ms
    const d = e.type !== 'pointerup' ? 0 : v < -.22 ? 1 : v > .22 ? -1 : dy < -h * .2 ? 1 : dy > h * .2 ? -1 : 0;
    const way = h - Math.min(h, Math.abs(dy)), ms = Math.abs(v) > .22 ? Math.max(190, Math.min(320, way / Math.abs(v) * 1.5)) : 280;
    if (!d) fySettle(260); else if (fyGo(d, ms)) buzz(6);
  };
  fy.addEventListener('pointerup', end); fy.addEventListener('pointercancel', end);
  fy.addEventListener('click', e => { if (noClick){ e.stopPropagation(); e.preventDefault() } }, true);
  window.addEventListener('resize', () => { if (cur === 'fuerdich') fyLayout(0, false) });
}

/* ---------- Suche ---------- */
let qTok = 0, qTimer;
$('#q').addEventListener('input', e => { clearTimeout(qTimer); qTimer = setTimeout(() => search(e.target.value), 300) });
/* Schon bewertet → nur anzeigen (ändern geht im Film-Fenster), sonst schnell bewerten */
function resRow(it){
  const s = st(it.id);
  return `<div class="res" data-id="${esc(it.id)}">${posterSlot(it,'th')}
    <div class="rt" data-open><b>${esc(it.t)}</b><small>${esc(it.y||'')} · ${typeName(it)}${it.a?.length?' · '+esc(it.a.slice(0,2).join(', ')):''}</small></div>
    ${s && LABEL[s] ? `<span class="rbadge s-${s}" title="${LABEL[s]}">${RB(s)}</span>` : ''}${liked(it.id) ? `<span class="rbadge s-later" title="Auf deiner Watchlist">${ICON.like}</span>` : ''}<svg class="rgo" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></div>`;
}
/* ---------- Filter ---------- */
/* Jedes Genre hat seine Farbe (Tags, Auswahl, Liste) */
const GCOL = {Action:'#ff6b3d',Abenteuer:'#f2a541',Animation:'#ffd23f','Komödie':'#ffe066',Krimi:'#8d99ae',Drama:'#b388ff',Thriller:'#ef476f',Horror:'#c1121f',
  'Sci-Fi':'#4cc9f0',Fantasy:'#9d4edd',Superhelden:'#3a86ff',Romantik:'#ff8fab',Familie:'#80ed99',Mystery:'#7b6cf6',Krieg:'#a3b18a',Western:'#d4a373',Musical:'#f15bb5',Doku:'#90be6d',Historie:'#bc8a5f',Reality:'#f9c74f'};
const gCol = g => GCOL[g] || `hsl(${hue(g)} 70% 65%)`;
const gTag = g => `<span class="tag gt" style="--gc:${gCol(g)}">${esc(g)}</span>`;
const GENRES = ['Action','Abenteuer','Animation','Komödie','Krimi','Drama','Thriller','Horror','Sci-Fi','Fantasy','Superhelden','Romantik','Familie','Mystery','Krieg','Western','Musical','Doku'];
const F = {k:'', g:[], actor:'', dir:'', sort:'pop'};
const fCount = () => (F.k?1:0) + F.g.length + (F.actor?1:0) + (F.dir?1:0) + (F.sort!=='pop'?1:0);
const fActive = () => fCount() > 0;
const fMatch = (it, gx) => it && (!F.k || it.k === F.k) && F.g.every(g => (gx || it.g || []).includes(g)) && !(it.y > new Date().getFullYear());
function renderFChips(){
  const c = [];
  if (F.k) c.push(['k', F.k === 'tv' ? 'Serien' : 'Filme']);
  F.g.forEach(g => c.push(['g:'+g, g]));
  if (F.actor) c.push(['actor', 'Mit ' + F.actor]);
  if (F.dir) c.push(['dir', 'Regie: ' + F.dir]);
  if (F.sort !== 'pop') c.push(['sort', 'Neueste zuerst']);
  $('#fchips').innerHTML = c.map(([k,l]) => `<button data-x="${esc(k)}">${esc(l)}<i>×</i></button>`).join('');
  $('#fbtn').classList.toggle('on', c.length > 0);
  $('#fbtn b').textContent = c.length || '';
}
$('#fchips').onclick = e => {
  const b = e.target.closest('[data-x]'); if (!b) return;
  const k = b.dataset.x;
  if (k.startsWith('g:')) F.g = F.g.filter(g => g !== k.slice(2)); else F[k] = k === 'sort' ? 'pop' : '';
  renderFChips(); search($('#q').value);
};
$('#fbtn').onclick = () => {
  const T = {...F, g:[...F.g], mix:[...MIX]};
  const seg = (name, opts, val) => `<div class="fseg" data-f="${name}">${opts.map(([v,l]) => `<button data-v="${v}" class="${val===v?'on':''}">${l}</button>`).join('')}</div>`;
  const inp = (id, ph, v) => `<label><input class="fin" id="${id}" placeholder="${ph}" value="${esc(v)}" autocomplete="off" autocorrect="off" spellcheck="false"></label>`;
  const G1 = ['Komödie', 'Action', 'Thriller', 'Horror', 'Drama', 'Sci-Fi', 'Romantik'], GA = [...G1, ...GENRES.filter(g => !G1.includes(g))];      // die ersten sieben stehen sofort da, der Rest hinter „Mehr“
  const draw = () => `<div class="fl"><div class="flh"><h3>Filter</h3><button id="freset">Zurücksetzen</button></div>
    <div class="fl2">${seg('k', [['','Alles'],['movie','Filme'],['tv','Serien']], T.k)}${seg('sort', [['pop','Beliebt'],['new','Neu']], T.sort)}</div>
    <label class="flw"><b>Wie …</b><span id="fwm"></span><input id="fwie" type="search" enterkeyhint="done" autocomplete="off" autocorrect="off" spellcheck="false"></label><div class="fsug wie" data-for="fwie"></div>
    <div class="flg${T.g.some(g => !G1.includes(g)) ? ' all' : ''}">${GA.map((g, i) => `<button data-g="${g}" class="fchip gch${i > 6 ? ' mo' : ''}${T.g.includes(g) ? ' on' : ''}" style="--gc:${gCol(g)}">${g}</button>`).join('')}<button id="fmore"><span>Mehr</span><span>Weniger</span></button></div>
    <div class="fl2 fli">${inp('fact', 'Schauspieler:in', T.actor)}${inp('fdir', 'Regie', T.dir)}</div><div class="fsug" data-for="fact"></div><div class="fsug" data-for="fdir"></div>
    <button class="btn" id="fok">Anzeigen</button></div>`;
  openSheet(draw());
  const sc = $('#sheetc'); let sgT = 0, sgN = 0;
  const take = () => { const {mix, ...f} = T; f.actor = $('#fact').value.trim(); f.dir = $('#fdir').value.trim(); const neu = mix.join() !== MIX.join(); Object.assign(F, f); MIX.splice(0, MIX.length, ...mix); closeSheet(); renderFChips(); return neu };
  /* Wie …: nur tippen, Treffer kommen klein darunter. Filme, oder Serien, wenn oben „Serien“ an ist */
  const wKind = () => T.k === 'tv' ? 'tv' : 'movie';
  const wDraw = () => {
    T.mix = T.mix.filter(id => item(id) && (item(id).k === 'tv' ? 'tv' : 'movie') === wKind());
    $('#fwm').innerHTML = T.mix.map(id => `<button data-wx="${esc(id)}" aria-label="${esc(item(id).t)} entfernen">${posterSlot(item(id), 'gimg')}<i>${XS}</i></button>`).join(''); fillPosters($('#fwm'));
    $('#fwie').placeholder = T.mix.length ? 'Noch einer?' : wKind() === 'tv' ? 'Serie suchen' : 'Film suchen';
  };
  const wSug = l => { const b = sc.querySelector('.fsug.wie'); if (!b) return; b.innerHTML = l.map(it => `<button data-wie="${esc(it.id)}">${posterSlot(it, 'gimg')}<span>${esc(it.t)}<small>${esc(it.y || '')}</small></span></button>`).join(''); b.scrollLeft = 0; fillPosters(b) };
  wDraw();
  const sug = (id, l) => { const b = sc.querySelector(`.fsug[data-for="${id}"]`); if (b) b.innerHTML = l.map(p => `<button data-sug="${esc(p.n)}">${p.img ? `<img src="${esc(p.img)}" alt="" referrerpolicy="no-referrer">` : ''}${esc(p.n)}</button>`).join('') };
  sc.oninput = e => { const {id, value} = e.target; if (!['fwie', 'fact', 'fdir'].includes(id)) return; clearTimeout(sgT); const n = ++sgN;
    if (id === 'fwie'){
      if (norm(value).length < 2) return wSug([]);
      sgT = setTimeout(() => wieFind(value.trim(), wKind(), T.mix, l => { if (n === sgN) wSug(l) }), 200); return;
    }
    if (value.trim().length < 3) return sug(id, []);
    sgT = setTimeout(() => findPeople(value.trim(), id === 'fdir').then(l => { if (n === sgN) sug(id, l.filter(p => p.pop > .3).slice(0, 4)) }).catch(() => {}), 280) };
  sc.onclick = e => {
    const sb = e.target.closest('[data-sug]'); if (sb){ const w = sb.parentNode; sgN++; $('#' + w.dataset.for).value = sb.dataset.sug; w.innerHTML = ''; return }
    const wi = e.target.closest('[data-wie]'); if (wi){ sgN++; buzz(6); T.mix.push(wi.dataset.wie); $('#fwie').value = ''; wSug([]); wDraw(); return $('#fwie').focus() }
    const wx = e.target.closest('[data-wx]'); if (wx){ e.preventDefault(); T.mix = T.mix.filter(x => x !== wx.dataset.wx); return wDraw() }
    const g = e.target.closest('[data-g]');
    if (g){ const i = T.g.indexOf(g.dataset.g); i < 0 ? T.g.push(g.dataset.g) : T.g.splice(i,1); g.classList.toggle('on'); return }
    const v = e.target.closest('[data-v]');
    if (v){ const f = v.parentNode.dataset.f; T[f] = v.dataset.v; v.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === v)); if (f === 'k'){ sgN++; $('#fwie').value = ''; wSug([]); wDraw() } return }
    if (e.target.closest('#freset')){ Object.assign(T, {k:'', g:[], actor:'', dir:'', sort:'pop'}); T.mix = []; sc.innerHTML = draw(); wDraw(); return }
    if (e.target.closest('#fmore')) return void sc.querySelector('.flg').classList.toggle('all');
    if (e.target.closest('#fok')){
      const neu = take(); if (!MIX.length || F.actor || F.dir) mixOn = false;      // nach einer Person suchen geht vor
      if (MIX.length && (neu || !mixOn) && !F.actor && !F.dir) mixGo(); else search($('#q').value);
    }
  };
};
/* Personen über Wikidata: alle Filme/Serien mit einer Schauspielerin oder von einem Regisseur */
const PERSON = {};
async function wdPerson(name){
  const key = norm(name); if (PERSON[key]) return PERSON[key];
  const j = await (await fetch(`${WD}/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=de&uselang=de&type=item&limit=7&format=json&origin=*`)).json();
  const c = j.search || [];
  const hit = c.find(x => /schauspiel|regisseur|filmemacher|actor|actress|director|filmmaker|comedian|komiker|rapper|sänger|singer|produzent|drehbuch/i.test(x.description||'')) || c[0];
  return PERSON[key] = hit ? {id:hit.id, label:hit.label} : null;
}
async function wdByPerson(pid, prop){
  const key = prop + pid; if (PERSON[key]) return PERSON[key];
  const retry = async f => { try{ return await f() }catch{ await new Promise(r => setTimeout(r, 1500)); return f() } };
  const rows = await retry(() => sparql(`SELECT ?item (MAX(?sl0) AS ?sl) WHERE { ?item wdt:${prop} wd:${pid}; wdt:P31 ?c; wikibase:sitelinks ?sl0. VALUES ?c { ${FILM_CLS} ${TV_CLS} } } GROUP BY ?item ORDER BY DESC(?sl) LIMIT 120`));
  const ids = rows.map(b => b.item.value.split('/').pop());
  const need = ids.filter(i => !item('wd:' + i)), recs = new Map();
  for (let i = 0; i < need.length; i += 80){
    const r = await retry(() => wdHydrate(need.slice(i, i + 80)));
    addPool(r); r.forEach(x => recs.set(x.id, x));
  }
  // Filme, die schon im Katalog stehen, unter ihrer Katalog-ID nehmen
  const catFor = r => { if (!r) return null; const x = fromWd(r);
    return CATALOG.find(c => c.k === x.k && Math.abs((c.y||0) - (x.y||0)) <= 1 && ((c.w && x.w && norm(c.w) === norm(x.w)) || norm(c.o) === norm(x.o) || norm(c.t) === norm(x.t))) };
  return PERSON[key] = ids.map(i => item('wd:' + i) || catFor(recs.get('wd:' + i))).filter(Boolean);
}
/* Namen finden, auch falsch geschrieben („Jack Gylenhal“ → Jake Gyllenhaal): erst TMDB, dann die Tippfehler-Suche von Wikipedia und die einzelnen Wörter */
async function wikiNames(q){
  const get = async l => (await (await fetch(`https://${l}.wikipedia.org/w/api.php?action=opensearch&profile=fuzzy&limit=6&format=json&origin=*&search=${encodeURIComponent(q)}`)).json())[1] || [];
  const l = (await Promise.all(['de', 'en'].map(x => get(x).catch(() => [])))).flat().map(n => n.replace(/\s*\([^)]*\)$/, ''));
  return l.filter((n, i) => l.findIndex(x => norm(x) === norm(n)) === i);
}
/* Wie gut passt ein Name zur Eingabe? 0 = gar nicht, 1 = genau */
function nameNear(q, name){
  const a = norm(q).split(' ').filter(Boolean), b = norm(name).split(' ').filter(Boolean); if (!a.length) return 0;
  let sum = 0;
  for (const w of a){
    const tol = w.length >= 8 ? 3 : w.length >= 4 ? 2 : w.length >= 3 ? 1 : 0;
    const best = Math.max(0, ...b.map(n => { if (n === w) return 1; if (w.length >= 2 && n.startsWith(w)) return .95; const d = editDist(w, n, tol); return d <= tol && d < w.length / 1.5 ? 1 - d / Math.max(w.length, n.length) : 0 }));
    if (!best) return 0; sum += best;
  }
  return sum / a.length;
}
const PQ = new Map();
function findPeople(q, dir){
  const k = norm(q); if (!S.key || k.length < 2) return Promise.resolve([]);
  if (!PQ.has(k)){ PQ.set(k, (async () => {
    const ask = async n => (await tmdb('/search/person', {query:n})).results || [], out = new Map(), take = l => l.forEach(p => { const s = nameNear(q, p.name); if (s && !p.adult) out.set(p.id, {id:p.id, n:p.name, s, pop:p.popularity || 0, dir:p.known_for_department === 'Directing', img:p.profile_path ? 'https://image.tmdb.org/t/p/w185' + p.profile_path : null}) });
    take(await ask(q));
    if (![...out.values()].some(p => p.pop > 1)){
      const names = (await wikiNames(q)).filter(n => nameNear(q, n)).slice(0, 2), ws = k.split(' ').filter(w => w.length >= 4).sort((a, b) => b.length - a.length).slice(0, 2);
      (await Promise.all([...names, ...ws].map(n => ask(n).catch(() => [])))).forEach(take);
    }
    return [...out.values()];
  })().catch(e => { PQ.delete(k); throw e })) }
  const w = p => p.s * 4 + Math.log10(p.pop + 1) * 1.5 + (dir && p.dir ? 1.5 : 0);
  return PQ.get(k).then(l => [...l].sort((a, b) => w(b) - w(a)));
}
/* Alles, wo die Person mitspielt (oder Regie führt). gx = Genres von TMDB: Unsere eigenen Einträge kennen oft nur zwei, dann fehlte z. B. „Thriller“ */
const PT = new Map();
function personTitles(p, dir){
  const k = p.id + (dir ? 'd' : 'a');
  if (!PT.has(k)) PT.set(k, tmdb(`/person/${p.id}/combined_credits`).then(j => {
    const m = new Map();
    for (const x of (dir ? (j.crew || []).filter(c => c.job === 'Director') : (j.cast || []).filter(c => !/\b(self|himself|herself|selbst)\b|archiv/i.test(c.character || '')))){
      if ((x.genre_ids || []).some(g => [10763, 10764, 10767].includes(g)) || (x.media_type === 'tv' && !dir && x.episode_count < 2)) continue;
      const y = fromTmdb(x); if (y && y.y && (y.poster || y.votes > 20)) m.set(y.id, y);
    }
    const l = [...m.values()].map(x => ({x, it:knownTwin(x) || x}));
    return l.map(({x, it}) => { if (!item(it.id)) POOL.set(it.id, it); return {it, gx:[...new Set([...(it.g || []), ...x.g])], votes:x.votes} }).sort((a, b) => b.votes - a.votes);
  }).catch(e => { PT.delete(k); throw e }));
  return PT.get(k);
}
async function filterSearch(q){
  const tok = qTok, box = $('#results'), nq = norm(q);
  const tmatch = it => !nq || norm(it.t).includes(nq) || norm(it.o).includes(nq) || (it.f && norm(frName(it)).includes(nq));
  const sortF = a => a.sort((x,y) => F.sort === 'new' ? (y.y||0) - (x.y||0) || (y.pop??120) - (x.pop??120) : (y.pop??120) - (x.pop??120));
  let base, head = 'Ergebnisse';
  const person = F.actor || F.dir;
  if (person && S.key){
    box.innerHTML = '<p class="muted">Suche Filme …</p>';
    try{
      const lists = [], who = [];
      for (const [f, dir] of [['actor', false], ['dir', true]]){
        if (!F[f]) continue;
        const [p] = await findPeople(F[f], dir); if (tok !== qTok) return;
        if (!p){ box.innerHTML = `<p class="muted">„${esc(F[f])}“ haben wir nicht gefunden. Probier nur den Nachnamen.</p>`; return }
        if (F[f] !== p.n){ F[f] = p.n; renderFChips() }                    // richtig geschrieben übernehmen
        lists.push(await personTitles(p, dir)); who.push((dir ? 'Regie: ' : 'Mit ') + p.n);
      }
      if (tok !== qTok) return;
      const l = lists.reduce((a, b) => a.filter(x => b.some(y => y.it.id === x.it.id))).filter(x => fMatch(x.it, x.gx) && tmatch(x.it));
      if (F.sort === 'new') l.sort((a, b) => (b.it.y || 0) - (a.it.y || 0) || b.votes - a.votes);
      box.innerHTML = l.length ? `<div class="sec">${esc(who.join(' · '))} · ${l.length}</div>${l.slice(0, 80).map(x => resRow(x.it)).join('')}` : `<p class="muted">${esc(who.join(' · '))}: Mit diesem Filter ist nichts dabei. Lockere ihn ein bisschen.</p>`;
      fillPosters(box);
    }catch{ if (tok === qTok) box.innerHTML = '<p class="muted">TMDB antwortet gerade nicht. Versuch es gleich nochmal.</p>' }
    return;
  }
  if (person){
    box.innerHTML = '<p class="muted">Suche Filme …</p>';
    try{
      const lists = [];
      for (const [name, prop] of [[F.actor,'P161'],[F.dir,'P57']]){
        if (!name) continue;
        const p = await wdPerson(name);
        if (!p){ lists.push([]); continue }
        const l = await wdByPerson(p.id, prop);
        lists.push(l);
        head = (F.actor && F.dir) ? 'Ergebnisse' : (prop === 'P161' ? `Mit ${p.label}` : `Regie: ${p.label}`);
      }
      const ids = lists.reduce((acc, l) => acc ? acc.filter(x => l.some(y => y.id === x.id)) : l, null) || [];
      // Katalog-Duplikate: Katalog-Version bevorzugen
      base = ids;
    }catch{ if (tok === qTok) box.innerHTML = '<p class="muted">Wikidata antwortet gerade nicht. Versuch es gleich nochmal.</p>'; return }
  } else {
    base = [...CATALOG, ...Object.values(S.items).map(x => item(x.id)), ...POOL.values()];
  }
  if (tok !== qTok) return;
  const res = sortF([...new Map(base.filter(it => fMatch(it) && tmatch(it)).map(i => [i.id, i])).values()]).slice(0, 60);
  box.innerHTML = res.length ? `<div class="sec">${esc(head)} · ${res.length}${res.length === 60 ? '+' : ''}</div>${res.map(resRow).join('')}` : '<p class="muted">Nichts gefunden. Lockere den Filter ein bisschen.</p>';
  fillPosters(box);
}
/* ---------- Smart-Suche: Tippfehler, Teil-Wörter, Figuren/Begriffe („Minion“ → Ich – Einfach unverbesserlich) ---------- */
function editDist(a, b, max){
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({length:b.length + 1}, (_, i) => i), pp = null;
  for (let i = 1; i <= a.length; i++){
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++){
      let v = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1));
      if (pp && i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) v = Math.min(v, pp[j-2] + 1);   // vertauschte Buchstaben
      cur.push(v); if (v < best) best = v;
    }
    if (best > max) return max + 1;
    pp = prev; prev = cur;
  }
  return prev[b.length];
}
const tolerance = w => w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0;
const tolWhole = w => w.length >= 11 ? 3 : w.length >= 6 ? 2 : w.length >= 4 ? 1 : 0;
/* Wie gut passt ein Titel zur Suche? 0 = gar nicht */
function matchScore(it, nq, qw){
  const t = norm(it.t), o = norm(it.o), fr = it.f ? norm(frName(it)) : '';
  if (t === nq || o === nq) return 100;
  if (t.startsWith(nq) || o.startsWith(nq)) return 80;
  if ((' ' + t).includes(' ' + nq) || (' ' + o).includes(' ' + nq)) return 65;   // nur ab Wortanfang („minion“ ≠ „Dominion“)
  if (fr && (' ' + fr).includes(' ' + nq)) return 55;
  // ohne Leerzeichen („starwars“, „spider man“) und mit Tippfehlern im ganzen Titel („intersteller“)
  const cq = nq.replace(/ /g, ''), ct = t.replace(/ /g, ''), co = o.replace(/ /g, '');
  if (cq.length >= 4 && (ct.startsWith(cq) || co.startsWith(cq))) return 75;
  const tw = tolWhole(cq);
  if (tw && [ct, co].some(x => x && editDist(cq, x.slice(0, cq.length), tw) <= tw && editDist(cq, x.slice(0, cq.length + 1), tw) <= tw + 1)) return 42;
  if ((it.a||[]).some(a => norm(a).includes(nq))) return 45;
  // Wort für Wort mit Tippfehler-Toleranz
  const words = [...new Set(`${t} ${o} ${fr} ${(it.a||[]).map(norm).join(' ')}`.split(' ').filter(Boolean))];
  let sum = 0, miss = qw.length > 2 ? Math.floor(qw.length / 3) : 0;      // bei langen Eingaben darf ein Wort danebenliegen
  for (const q of qw){
    let best = 0;
    for (const w of words){
      if (w.startsWith(q) && q.length >= 3){ best = Math.max(best, 1); break }
      const tol = tolerance(q);
      if (tol && editDist(q, w.slice(0, q.length + tol), tol) <= tol) best = Math.max(best, .8);
    }
    if (!best && miss-- <= 0) return 0;
    sum += best;
  }
  return 20 + 20 * sum / qw.length;
}
/* Wikipedia-Volltextsuche (versteht Begriffe, Figuren, Tippfehler) → Wikidata-Kennungen von Filmen/Serien */
const FILMDESC = /film|serie|sitcom|anime|miniserie|fernseh|zeichentrick|tv series|television|show/i, NOTFILM = /liste|list of|verleihung|award|schauspieler|regisseur|actor|actress|director|filmreihe|franchise|figur|character|unternehmen|company|album|lied|song|videospiel|video game|roman|novel/i;
async function wikiSmart(q){
  const words = norm(q).split(' ').filter(Boolean);
  const fuzzy = words.map(w => w.length >= 4 ? w + '~' : w).join(' ');
  const run = async (lang, sq) => {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=12&prop=pageprops|description&ppprop=wikibase_item&gsrsearch=${encodeURIComponent(sq)}`;
    const j = await (await fetch(u)).json();
    return Object.values(j.query?.pages || {}).sort((a,b) => a.index - b.index)
      .filter(p => p.pageprops?.wikibase_item && FILMDESC.test(p.description || '') && !NOTFILM.test(p.description || ''))
      .map(p => ({qid:p.pageprops.wikibase_item, lang, title:p.title}));
  };
  const [de, en, se] = await Promise.all([run('de', q + ' film'), run('en', q + ' film'), run('de', q + ' serie')].map(p => p.catch(() => [])));
  // Tippfehler-Suche nur, wenn die normale kaum etwas findet
  const fz = de.length + en.length < 3 ? await run('de', fuzzy + ' film').catch(() => []) : [];
  const seen = new Set(), out = [];
  for (const [l, n] of [[de, 8], [fz, 5], [en, 5], [se, 3]]) for (const x of l.slice(0, n)) if (!seen.has(x.qid)){ seen.add(x.qid); out.push(x) }
  return out;
}
const catByWiki = new Map(CATALOG.flatMap(c => [c.w && ['en:' + norm(c.w), c], c.dw && ['de:' + norm(c.dw), c]].filter(Boolean)));
async function smartRemote(q){
  const hits = await wikiSmart(q);
  const res = [], need = [];
  for (const h of hits){
    const c = catByWiki.get(h.lang + ':' + norm(h.title)) || item('wd:' + h.qid);
    if (c) res.push([h.qid, c]); else need.push(h.qid);
  }
  if (need.length){ try{
    const recs = await wdHydrate(need);
    addPool(recs);
    // Titel, die es schon im Katalog gibt, auf den Katalog-Eintrag abbilden
    for (const r of recs){ if (item(r.id)) continue; const x = fromWd(r);
      const c = CATALOG.find(c => Math.abs((c.y||0) - (x.y||0)) <= 1 && (norm(c.t) === norm(x.t) || norm(c.o) === norm(x.o)));
      if (c) catByWiki.set('qid:' + r.id.slice(3), c) }
  }catch{} }
  const out = new Map();
  for (const h of hits){ const it = catByWiki.get(h.lang + ':' + norm(h.title)) || item('wd:' + h.qid) || catByWiki.get('qid:' + h.qid); if (it && !out.has(it.id)) out.set(it.id, it) }
  return [...out.values()];
}
/* Genre eintippen („thriller“, „horrorfilme“, „lustige serien“) → passende Titel */
const GALIAS = {Action:'action actionfilm',Abenteuer:'abenteuer adventure',Animation:'animation animiert zeichentrick trickfilm anime cartoon',
  'Komödie':'komodie komoedie comedy lustig lustige witzig witzige humor',Krimi:'krimi crime kriminal',Drama:'drama dramen',Thriller:'thriller spannend spannende',
  Horror:'horror grusel gruselig gruselige scary slasher',
  'Sci-Fi':'scifi sciencefiction weltraum',Fantasy:'fantasy magie',Superhelden:'superhelden superheld superhero superheroes',
  Romantik:'romantik romantisch romantische romance liebesfilm liebesfilme romcom',Familie:'familie familienfilm kinderfilm kinderfilme family',
  Mystery:'mystery mysterios',Krieg:'krieg kriegsfilm',Western:'western',Musical:'musical',Doku:'doku dokus dokumentation dokumentarfilm documentary'};
const GWORDS = Object.entries(GALIAS).flatMap(([g, l]) => l.split(' ').map(w => [w, g]));
const KWORDS = {film:'movie',filme:'movie',movie:'movie',movies:'movie',serie:'tv',serien:'tv',series:'tv',show:'tv',shows:'tv'};
const FILLER = new Set(['beste','besten','gute','guter','gutes','top','neue','neuer','neues','neu','neuste','neueste','alte','klassiker','mit','und','ein','eine']);
function genreQuery(nq){
  const ws = nq.replace(/science fiction|sci fi/g, 'scifi').split(' ').filter(Boolean);
  let g = null, k = '', fresh = false;
  for (let w of ws){
    if (KWORDS[w]){ k = KWORDS[w]; continue }
    if (FILLER.has(w)){ if (/^neu/.test(w)) fresh = true; continue }
    const m = w.match(/^(.{4,}?)(filme?|serien?)$/);
    if (m){ w = m[1]; k = /^s/.test(m[2]) ? 'tv' : 'movie' }
    let hit = GWORDS.find(([a]) => a === w)?.[1];
    if (!hit){ const tol = tolerance(w); if (tol) hit = GWORDS.find(([a]) => Math.abs(a.length - w.length) <= tol && editDist(w, a, tol) <= tol)?.[1] }
    if (!hit || (g && g !== hit)) return null;      // ein Wort, das kein Genre ist → normale Titelsuche
    g = hit;
  }
  return g ? {g, k, fresh} : null;
}
function genreResults(G){
  const yr = new Date().getFullYear();
  const pool = new Map([...CATALOG, ...Object.values(S.items).map(x => item(x.id)), ...POOL.values()].filter(Boolean).map(i => [i.id, i]));
  return [...pool.values()].filter(it => (it.g||[]).includes(G.g) && (!G.k || it.k === G.k) && !(it.y > yr))
    .sort((a,b) => G.fresh ? (b.y||0) - (a.y||0) || (b.pop ?? 120) - (a.pop ?? 120) : (b.pop ?? 120) + hype(b) * 400 - (a.pop ?? 120) - hype(a) * 400).slice(0, 60);
}
$('#results').addEventListener('click', e => { const b = e.target.closest('[data-gf]'); if (!b) return; e.stopPropagation();
  Object.assign(F, {g:[b.dataset.gf], k:b.dataset.gk || ''}); $('#q').value = ''; renderFChips(); search('') }, true);
/* Genre/Stichwort über TMDB: Filme & Serien dazu, beliebteste zuerst */
async function kwSearch(tok, term, label){
  const box = $('#results');
  box.innerHTML = '<p class="muted">Suche passende Filme & Serien …</p>';
  try{
    const k = await tmdbKeyword(term); if (tok !== qTok) return;
    if (!k){ box.innerHTML = '<p class="muted">Dazu gibt es gerade nichts.</p>'; return }
    const t = 'kw:' + k.id + ':' + (label || k.name);
    const [m, tv] = await Promise.all([tmdbDiscover('movie', [t], 2), tmdbDiscover('tv', [t], 1)]); if (tok !== qTok) return;
    const res = [...m, ...tv].sort((a,b) => (b.pop ?? 0) - (a.pop ?? 0)).slice(0, 60);
    box.innerHTML = res.length ? `<div class="sec">Genre: ${esc(label || k.name)} · ${res.length}</div><button class="gfset" data-fyt="${esc(t)}">Bei „Für dich“ nur noch das zeigen →</button>${res.map(resRow).join('')}` : '<p class="muted">Dazu gibt es gerade nichts.</p>';
    fillPosters(box);
  }catch{ if (tok === qTok) box.innerHTML = '<p class="muted">TMDB antwortet gerade nicht. Versuch es gleich nochmal.</p>' }
}
$('#results').addEventListener('click', e => { const b = e.target.closest('[data-kw]'); if (!b) return; e.stopPropagation(); kwSearch(++qTok, b.dataset.kw) }, true);
$('#results').addEventListener('click', e => { const b = e.target.closest('[data-fyt]'); if (!b) return; e.stopPropagation(); location.hash = '#fuerdich'; setTimeout(() => fySetGenres([...FYG.filter(isPv), b.dataset.fyt]), 300) }, true);
const meantHTML = t => `<button class="meant" data-q="${esc(t)}">Meintest du <b>„${esc(t)}“</b>?</button>`;
$('#results').addEventListener('click', e => { const m = e.target.closest('[data-q]'); if (!m) return; e.stopPropagation(); qSave({q:m.dataset.q}); $('#q').value = m.dataset.q; $('#q').blur(); search(m.dataset.q) }, true);
/* TMDB versteht keine Tippfehler. Findet es nichts Bekanntes, das so heißt, holt Wikipedia die richtige Schreibweise und wir fragen damit nochmal. fix = richtig geschriebener Titel */
async function tmdbTitles(q){
  const ask = async x => (await tmdb('/search/multi', {query:x, include_adult:false})).results || [], conv = l => l.map(x => fromTmdb(x)).filter(Boolean);
  const nq = norm(q), qw = nq.split(' ').filter(w => w.length >= 2), res = await ask(q), titles = conv(res);
  if (titles.some(x => x.votes >= 50 && matchScore(x, nq, qw) >= 65) || nq.length < 4) return {titles, res, fix:''};
  const cq = nq.replace(/ /g, ''), max = Math.min(4, Math.ceil(cq.length * .25)), dist = n => { const c = norm(n).replace(/ /g, ''); return Math.min(editDist(cq, c, max), editDist(cq, c.slice(0, cq.length), max) + .5) };
  const names = (await wikiNames(q).catch(() => [])).map(n => [dist(n), n]).filter(x => x[0] <= max && norm(x[1]) !== nq).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]);
  const more = await Promise.all(names.map(n => ask(n).then(conv).catch(() => []))), good = []; let fix = '';
  more.forEach((l, i) => { const nn = norm(names[i]), w = nn.split(' '), hit = l.filter(x => x.votes >= 20 && matchScore(x, nn, w) >= 65); if (hit.length && !fix) fix = names[i]; good.push(...hit.slice(0, 8)) });
  const all = [...good, ...titles]; return {titles:all.filter((x, i) => all.findIndex(y => y.id === x.id) === i), res, fix};
}
/* „Ähnlich wie …“ zum besten Treffer */
async function alike(it){
  const key = 'r:' + it.id; let list = TM[key]?.at > Date.now() - 3 * 864e5 ? TM[key].list : null;
  if (!list){
    const id = await tmdbId(it); if (!id) return [];
    list = ((await tmdb(`/${it.k === 'tv' ? 'tv' : 'movie'}/${id}/recommendations`)).results || []).slice(0, 12).map(x => fromTmdb(x, it.k)).filter(x => x?.poster);
    TM[key] = {at:Date.now(), list}; saveTM();
  }
  const l = list.map(x => knownTwin(x) || x); l.forEach(x => { if (!item(x.id)) POOL.set(x.id, x) }); return l;
}
$('#results').addEventListener('click', e => { const b = e.target.closest('[data-pall]'); if (!b) return; e.stopPropagation();
  Object.assign(F, {k:'', g:[], actor:'', dir:'', sort:'pop', [b.dataset.pall]:b.dataset.pn}); $('#q').value = ''; $('#q').blur(); renderFChips(); search('') }, true);
const QSTOP = new Set('der die das den dem ein eine einen von vom mit wo und in im am an auf the of and film filme serie serien'.split(' '));
let resSig = ''; const rateSig = () => Object.values(S.r).reduce((m, r) => Math.max(m, r.at || 0), 0) + '|' + Object.keys(S.r).length + '|' + Object.values(S.likes || {}).reduce((m, t) => m + t, 0);      // ändert sich bei jeder Bewertung
async function search(q){
  resSig = rateSig();
  const tok = ++qTok, box = $('#results'), nq = norm(q);
  searchMode();
  if (mixOn && !nq) return mixDraw();
  if (fActive()) return filterSearch(q);
  if (!nq){ renderSearchHome(); return }
  const SG = !genreQuery(nq) && S.key ? SUBG.find(([l, en]) => norm(l) === nq || norm(en) === nq || (nq.length >= 6 && editDist(nq, norm(l), 2) <= 2)) : null;
  if (SG) return kwSearch(tok, SG[1], SG[0]);
  const G = genreQuery(nq);
  if (G){
    const res = genreResults(G), lab = G.g + (G.k === 'tv' ? ' · Serien' : G.k === 'movie' ? ' · Filme' : '') + (G.fresh ? ' · neueste zuerst' : '');
    box.innerHTML = res.length ? `<div class="sec">${esc(lab)} · ${res.length}${res.length === 60 ? '+' : ''}</div><button class="gfset" data-gf="${esc(G.g)}" data-gk="${G.k}">Als Filter setzen – dann kannst du noch Jahr, Schauspieler & mehr wählen</button>${res.map(resRow).join('')}` : `<p class="muted">Noch keine ${esc(G.g)}-Titel geladen. Versuch es gleich nochmal.</p>`;
    fillPosters(box);
    return;
  }
  let qw = nq.split(' ').filter(w => w.length >= 2); { const l = qw.filter(w => !QSTOP.has(w)); if (l.length) qw = l }      // „der film mit dem hai“ → nur „hai“ zählt
  const pool = new Map([...CATALOG, ...Object.values(S.items).map(x => item(x.id)), ...POOL.values()].filter(Boolean).map(i => [i.id, i]));
  const uniq = [...pool.values()].map(it => [matchScore(it, nq, qw), it]).filter(x => x[0] > 0)
    .sort((a,b) => b[0] - a[0] || ((b[1].pop ?? 120) - (a[1].pop ?? 120))).map(x => x[1]).reduce((l, it) => {           // jeder Film nur einmal, der bewertete Eintrag gewinnt
      const i = l.findIndex(x => sameFilm(x, it));
      if (i < 0) l.push(it); else if (!st(l[i].id) && st(it.id)) l[i] = it;
      return l }, []).slice(0, 20);
  // Kein Titel fängt so an → wahrscheinlich vertippt: oben „Meintest du …?“ mit dem besten Treffer
  const best = Math.max(0, ...uniq.map(it => matchScore(it, nq, qw))), exact = best >= 65, near = best >= 41;
  if (exact) for (let i = uniq.length; i--;) if (matchScore(uniq[i], nq, qw) < 41) uniq.splice(i, 1);      // richtig getippt → nichts nur entfernt Ähnliches daneben
  let fix = '', who = null, like = null;      // richtige Schreibweise · Person und ihre Titel · Ähnliches zum besten Treffer
  let kwHit = null;       // Suchbegriff ist ein Genre/Stichwort bei TMDB (z. B. „heist“, „time loop“)
  const draw = (remote, loading) => {
    const top = !exact && !kwHit && (uniq[0] || remote[0]);
    const mean = exact || kwHit ? '' : fix || (!who && top && !norm(top.t).includes(nq) && !norm(top.o).includes(nq) ? top.t : ''), sug = mean ? meantHTML(mean) : '';
    const used = new Set([...uniq, ...remote].map(x => x.id)), rows = l => l.filter(x => !used.has(x.id) && used.add(x.id)).map(resRow).join('');
    const kwb = kwHit ? `<button class="kwgo" data-kw="${esc(kwHit.name)}"><b>Genre „${esc(kwHit.name)}“</b><span>Alle Filme & Serien dazu anzeigen →</span></button>` : '';
    const A = uniq.length ? `<div class="sec">Treffer</div>${uniq.map(resRow).join('')}` : '', B = remote.length ? `<div class="sec">${uniq.length && !(fix && !near) ? 'Das könntest du auch meinen' : 'Treffer'}</div>${remote.map(resRow).join('')}` : '';
    const P = who ? `<div class="sec">${who.dir ? 'Von' : 'Mit'} ${esc(who.p.n)} · ${who.l.length}</div>${who.l.slice(0, 8).map(resRow).join('')}${who.l.length > 8 ? `<button class="gfset" data-pall="${who.dir ? 'dir' : 'actor'}" data-pn="${esc(who.p.n)}">Alle ${who.l.length} anzeigen und filtern →</button>` : ''}` : '';
    const L = like ? rows(like.l) : '';
    box.innerHTML = kwb + sug + (exact ? A + P + B : fix && !near ? B + P + A : P + A + B) + (L ? `<div class="sec">Ähnlich wie „${esc(like.t)}“</div>${L}` : '') +
      (loading ? '<p class="muted">Suche …</p>' : (!uniq.length && !remote.length && !who ? '<p class="muted">Nichts gefunden. Probier einen anderen Begriff – zum Beispiel eine Figur, einen Schauspieler oder den englischen Titel.</p>' : ''));
    fillPosters(box);
  };
  draw([], q.length > 1);
  if (q.length < 2) return;
  await new Promise(r => setTimeout(r, 250));                 // erst suchen, wenn man kurz aufhört zu tippen
  if (tok !== qTok) return;
  let remote = [];
  try{
    if (S.key){
      const j = await tmdbTitles(q); if (tok !== qTok) return; fix = j.fix;
      const tw = j.titles.slice(0, 18).map(x => knownTwin(x) || x);          // was wir schon kennen, unter unserem Eintrag
      remote = tw.filter((x, i) => tw.findIndex(y => y.id === x.id) === i && !uniq.some(y => y.id === x.id));
      remote.forEach(x => { if (!item(x.id)) POOL.set(x.id, x) });
      if (!exact && q.trim().length >= 4){ try{ const kj = await tmdb('/search/keyword', {query:q.trim()}); kwHit = (kj.results || []).find(x => norm(x.name) === nq) || null }catch{} }
    }
  }catch{}
  // Ergebnisse zeigen, sobald die erste Quelle antwortet; die zweite kommt dazu
  const clean = l => { const shown = new Set(uniq.map(i => i.id)), keys = new Set(uniq.map(i => norm(i.o || i.t) + '|' + i.y));
    return l.map(x => x && (item(x.id) || x)).filter(x => { if (!x) return false; const k = norm(x.o || x.t) + '|' + x.y; if (shown.has(x.id) || keys.has(k)) return false; shown.add(x.id); keys.add(k); return true }).slice(0, 20) };
  const timeout = (p, ms) => Promise.race([p.catch(() => []), new Promise(r => setTimeout(() => r([]), ms))]);
  const pa = timeout(smartRemote(q), 9000), pb = S.key ? Promise.resolve([]) : timeout(wdSearch(q), 9000);
  let a = null, b = null; const again = () => { if (tok === qTok) draw(clean([...remote, ...(a || []), ...(b || [])]), a === null || b === null) };
  if (S.key){
    // Name eingegeben? Dann die Filme der Person dazu. Ein genau passender Titel geht vor, außer die Person ist bekannt
    if (!fix && nq.length >= 4) findPeople(q).then(async ([p]) => { if (!p || p.s < .6 || p.pop < (exact ? 4 : .8)) return; const l = await personTitles(p, p.dir); if (l.length){ who = {p, dir:p.dir, l:l.map(x => x.it)}; again() } }).catch(() => {});
    const fn = norm(fix), hit = exact ? uniq[0] : fix ? [...uniq, ...remote].map(x => [matchScore(x, fn, fn.split(' ')), x]).sort((a, b) => b[0] - a[0])[0]?.[1] : near ? uniq[0] : uniq.length ? null : remote[0];
    if (hit) alike(hit).then(l => { if (l.length){ like = {t:hit.t, l}; again() } }).catch(() => {});
  }
  pa.then(x => { a = x; if (tok === qTok) draw(clean([...remote, ...a, ...(b || [])]), b === null) });
  pb.then(x => { b = x; if (tok === qTok) draw(clean([...remote, ...(a || []), ...b]), a === null) });
  await Promise.all([pa, pb]);
}
/* ---- Suche: Startansicht in der Mitte; erst beim Antippen des Feldes rutscht es hoch und die letzten Suchen kommen ---- */
/* Die bunten Formen auf der Leinwand schweben langsam herum und prallen am Rand, am Titel, am Suchfeld und aneinander ab.
   Der ganze Weg wird einmal ausgerechnet (80 Sekunden, danach läuft er rückwärts) und von der Grafikkarte abgespielt: kostet beim Zuschauen nichts.
   Läuft nur, solange man die Leinwand sieht */
let dekoA = [], dekoK = '';
function dekoRun(){
  const v = $('#v-suche'), on = v.classList.contains('home') && v.offsetWidth > 0, L = v.querySelector('.s-lein'), E = [...L.children];
  if (!on) return dekoA.forEach(a => a.pause());
  const W = L.clientWidth, H = L.clientHeight, o = L.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(v.querySelector('.brand'));
  const box = (r, p) => [r.left - o.left - p, r.top - o.top - p, r.right - o.left + p + 4, r.bottom - o.top + p + 4], B = [box(rg.getBoundingClientRect(), 3), box(v.querySelector('.sbox').getBoundingClientRect(), 2)];
  const key = [W, H, ...B.flat()].map(Math.round).join(); if (key === dekoK) return dekoA.forEach(a => a.play());
  dekoK = key; dekoA.forEach(a => a.cancel()); dekoA = [];
  const SP = [[.03, .05, 13, 9], [.9, .06, -11, 12], [.72, .04, 12, -8], [.04, .97, 15, -7], [.2, .97, -12, -9], [.9, .96, -16, -8]], T = 80, DT = 1 / 50;
  const P = E.map((e, i) => { const w = e.offsetWidth, h = e.offsetHeight, [fx, fy, vx, vy] = SP[i % SP.length]; return {w, h, x:fx * (W - w), y:fy * (H - h), vx, vy, a:0, va:i % 2 ? 5 : -5, K:[]} });
  const hit = (p, [l, t, r, b]) => { const ox = Math.min(p.x + p.w - l, r - p.x), oy = Math.min(p.y + p.h - t, b - p.y); return ox > 0 && oy > 0 ? ox < oy ? 'x' : 'y' : '' };
  for (const p of P) for (const q of B) if (hit(p, q)){ if (p.y + p.h / 2 < (q[1] + q[3]) / 2) p.y = Math.max(0, q[1] - p.h - .5); else p.y = Math.min(H - p.h, q[3] + .5) }      // Start nie hinter Titel oder Suchfeld
  const note = (p, t) => p.K.push({offset:t / T, transform:`translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) rotate(${p.a.toFixed(1)}deg)`});
  P.forEach(p => note(p, 0));
  for (let n = 1, N = T / DT; n <= N; n++){
    const turn = new Set();
    for (const p of P){
      p.x += p.vx * DT; p.y += p.vy * DT; p.a += p.va * DT;
      if ((p.x <= 0 && p.vx < 0) || (p.x + p.w >= W && p.vx > 0)){ p.vx *= -1; p.va *= -1; turn.add(p) }
      if ((p.y <= 0 && p.vy < 0) || (p.y + p.h >= H && p.vy > 0)){ p.vy *= -1; p.va *= -1; turn.add(p) }
      if (Math.abs(p.a) > 12 && p.a * p.va > 0){ p.va *= -1; turn.add(p) }
      for (const q of B){ const d = hit(p, q); if (!d) continue;
        if (d === 'x' ? (p.x + p.w / 2 - (q[0] + q[2]) / 2) * p.vx < 0 : (p.y + p.h / 2 - (q[1] + q[3]) / 2) * p.vy < 0){ p['v' + d] *= -1; p.va *= -1; turn.add(p) } }
    }
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++){ const p = P[i], q = P[j], d = hit(p, [q.x, q.y, q.x + q.w, q.y + q.h]); if (!d) continue;
      const k = 'v' + d, s = d === 'x' ? q.x + q.w / 2 - p.x - p.w / 2 : q.y + q.h / 2 - p.y - p.h / 2; if ((p[k] - q[k]) * s <= 0) continue;      // kommen sich näher → tauschen ihr Tempo
      [p[k], q[k]] = [q[k], p[k]]; turn.add(p).add(q) }
    if (n === N) P.forEach(p => note(p, T)); else turn.forEach(p => note(p, n * DT));
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  dekoA = E.map((e, i) => { const a = e.animate(P[i].K, {duration:T * 1000, iterations:Infinity, direction:'alternate', easing:'linear'}); if (still) a.pause(); return a });
}
let sOpen = false;
function searchMode(){
  const v = $('#v-suche'), home = !sOpen && !mixOn && !$('#q').value.trim() && !fActive();
  if (home === v.classList.contains('home')) return dekoRun();
  const parts = ['.srow'].map(s => v.querySelector(s)), y0 = parts.map(p => p.getBoundingClientRect().top);
  v.classList.toggle('home', home); dekoRun();
  if (cur !== 'suche' || !v.offsetHeight) return;
  parts.forEach((p, n) => { p.getAnimations().forEach(a => a.cancel()); const d = y0[n] - p.getBoundingClientRect().top; if (d) p.animate([{transform:`translateY(${d}px)`}, {transform:'none'}], {duration:360, easing:'cubic-bezier(.2,.85,.25,1)'}) });
  (home ? v.querySelector('.top') : $('#results')).animate([{opacity:0}, {opacity:1}], {duration:300, delay:80, fill:'backwards'});
}
$('#q').addEventListener('focus', () => { if (sOpen) return; sOpen = true; searchMode(); if (!$('#q').value.trim() && !fActive() && !mixOn) renderSearchHome() });
$('#q').addEventListener('keydown', e => { if (e.key !== 'Enter') return; const q = $('#q').value.trim(); if (q) qSave({q}); clearTimeout(qTimer); search(q); $('#q').blur() });
$('#qx').onclick = () => { sOpen = mixOn = false; MIX.length = 0; clearTimeout(qTimer); $('#q').value = ''; $('#q').blur(); Object.assign(F, {k:'', g:[], actor:'', dir:'', sort:'pop'}); renderFChips(); search('') };
/* iPhone schiebt beim Öffnen der Tastatur manchmal die ganze Seite hoch – zurücksetzen, das Feld steht ja schon oben */
window.visualViewport?.addEventListener('resize', () => { if (cur === 'suche' && document.activeElement === $('#q')) window.scrollTo(0, 0) });
/* ---------- „Wie …“ (Filter) ----------
   Man tippt Filme ein, und daraus kommen passende. Gezählt wird, was TMDB zu jedem einzelnen empfiehlt (mehrfach empfohlen = passt zu allen),
   dazu gemeinsame Stichwörter („high school“, „buddy cop“) und Genres. Was man schon bewertet hat, bleibt draußen */
let mixOn = false, mixTok = 0, mixRes = null; const MIX = [], MIXMEM = new Map();
const mixName = l => { const n = l.map(x => x.t); return n.length < 3 ? n.join(' und ') : n.slice(0, 2).join(', ') + (n.length === 3 ? ' und ' + n[2] : ` und ${n.length - 2} mehr`) };
/* Vorschläge fürs Feld „Wie …“: erst was schon auf dem Gerät ist, dann TMDB (auch vertippt) */
async function wieFind(q, k, sel, show){
  const nq = norm(q), qw = nq.split(' ').filter(w => w.length >= 2), ok = it => it && (it.k === 'tv' ? 'tv' : 'movie') === k && !sel.includes(it.id);
  const pool = new Map([...CATALOG, ...Object.keys(S.items).map(item), ...POOL.values()].filter(ok).map(i => [i.id, i]));
  const one = l => l.filter((x, i) => l.findIndex(y => y.id === x.id || sameFilm(y, x)) === i).slice(0, 6);
  const loc = one([...pool.values()].map(it => [matchScore(it, nq, qw), it]).filter(x => x[0] >= 41 && x[0] !== 45).sort((a, b) => b[0] - a[0] || (b[1].pop ?? 120) - (a[1].pop ?? 120)).slice(0, 12).map(x => x[1]));
  show(loc); if (!S.key) return;
  try{
    const l = (await tmdbTitles(q)).titles.filter(x => x.poster && (x.votes >= 80 || norm(x.t) === nq)).map(x => knownTwin(x) || x).filter(ok); l.forEach(x => { if (!item(x.id)) POOL.set(x.id, x) });
    show(one([...loc.filter(x => matchScore(x, nq, qw) >= 65), ...l, ...loc]));
  }catch{}
}
async function mixSeed(it){
  if (MIXMEM.has(it.id)) return MIXMEM.get(it.id);
  const id = await tmdbId(it); if (!id) return null;
  const k = it.k === 'tv' ? 'tv' : 'movie', [j, p2] = await Promise.all([tmdb(`/${k}/${id}`, {append_to_response:'keywords,recommendations,similar'}), tmdb(`/${k}/${id}/recommendations`, {page:2}).catch(() => null)]);
  const conv = l => (l || []).map(x => fromTmdb(x, k)).filter(x => x?.poster);
  const d = {it, k, id, set:j.belongs_to_collection?.id || id, y:it.y, g:new Set((j.genres || []).flatMap(g => TMDB_GENRES[g.id] || [])), gid:(j.genres || []).map(g => g.id), kw:j.keywords?.keywords || j.keywords?.results || [], rec:conv([...(j.recommendations?.results || []), ...(p2?.results || [])]), sim:conv(j.similar?.results)};
  MIXMEM.set(it.id, d); return d;
}
async function mixFind(ids){
  const seeds = (await Promise.all(ids.map(item).filter(Boolean).map(x => mixSeed(x).catch(() => null)))).filter(Boolean); if (!seeds.length) throw new Error('TMDB');
  /* Teile derselben Reihe (21 und 22 Jump Street) sind zusammen EINE Stimme, sonst gehen die anderen unter */
  const size = {}; seeds.forEach(d => size[d.set] = (size[d.set] || 0) + 1); seeds.forEach(d => d.w = 1 / size[d.set]);
  const n = Object.keys(size).length, C = new Map(), own = new Set(seeds.map(d => `tmdb:${d.k}:${d.id}`));
  const add = (x, v, d) => { if (own.has(x.id)) return; const e = C.get(x.id) || C.set(x.id, {x, v:0, by:new Set()}).get(x.id); e.v += v; if (d) e.by.add(d.set), (e.its ||= []).push(d.it) };
  for (const d of seeds){ d.rec.forEach((x, i) => add(x, 1.7 * d.w * (1 - i / 60), d)); d.sim.forEach((x, i) => add(x, .45 * d.w * (1 - i / 30))) }
  /* gemeinsame Stichwörter, je Art (Film/Serie) */
  await Promise.all(['movie', 'tv'].map(async k => {
    const l = seeds.filter(d => d.k === k); if (!l.length) return;
    const cnt = new Map(), gc = new Map(); l.forEach(d => { d.kw.forEach(w => cnt.set(w.id, (cnt.get(w.id) || 0) + 1)); d.gid.forEach(g => gc.set(g, (gc.get(g) || 0) + 1)) });
    const both = [...cnt].filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).map(x => x[0]), kws = (l.length > 1 && both.length ? both : l.flatMap(d => d.kw.slice(0, 5).map(w => w.id))).slice(0, 8), gs = [...gc].filter(x => x[1] === l.length).map(x => x[0]).slice(0, 2);
    if (!kws.length) return;
    const ps = await Promise.all([1, 2].map(page => tmdb('/discover/' + k, {with_keywords:kws.join('|'), ...(gs.length ? {with_genres:gs.join(',')} : {}), 'vote_count.gte':150, sort_by:'vote_count.desc', page}).catch(() => null)));
    ps.flatMap(p => p?.results || []).map(x => fromTmdb(x, k)).filter(x => x?.poster).forEach((x, i) => add(x, .9 * (1 - i / 80)));
  }));
  const w = new Map(); seeds.forEach(d => d.g.forEach(g => w.set(g, (w.get(g) || 0) + d.w / n)));
  const must = [...w].filter(x => x[1] > .99).map(x => x[0]), ys = seeds.map(d => d.y).filter(Boolean), y0 = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0, now = new Date().getFullYear();
  const out = [...C.values()].filter(({x}) => x.votes >= 40 && x.y && x.y <= now).map(e => {
    const {x, by} = e, g = x.g || []; let v = e.v / Math.sqrt(n) + .8 * (by.size - 1);
    const gw = [1, .7, .5, .35, .3];                       // das erste Genre sagt am meisten: Pulp Fiction ist zuerst Thriller und nur nebenbei Komödie
    v += g.length ? 2.4 * g.reduce((a, q, i) => a + (w.get(q) || -.5) * (gw[i] || .2), 0) / g.reduce((a, q, i) => a + (gw[i] || .2), 0) : -1;
    v -= 1.1 * must.filter(q => !g.includes(q)).length / Math.max(1, must.length);
    for (const q of ['Animation', 'Doku', 'Horror', 'Familie']) if (g.includes(q) && !w.has(q)) v -= 1.3;      // ganz andere Ecke
    v += (x.va - 6.3) * .35 + Math.min(1, Math.log10(x.votes) / 4) * .7; if (y0) v -= Math.min(1, Math.abs(x.y - y0) / 35);
    return {x, v, by:e.its || []};
  }).sort((a, b) => b.v - a.v).slice(0, 70);
  const seen = new Set(), list = out.map(o => ({it:knownTwin(o.x) || o.x, by:o.by})).filter(o => !seen.has(o.it.id) && seen.add(o.it.id) && !ids.includes(o.it.id));
  list.forEach(o => { if (!item(o.it.id)) POOL.set(o.it.id, o.it) });
  return list;
}
const mixFree = o => { const r = st(o.it.id); return !isWatched(o.it.id) && r !== 'dismissed' };
async function mixGo(){
  if (!MIX.length) return; mixOn = true; mixRes = null; const t = ++mixTok; $('#q').value = ''; $('#q').blur(); qTok++;
  searchMode(); mixDraw(); $('#results').scrollTop = 0;
  try{ const l = S.key ? await mixFind([...MIX]) : []; if (t === mixTok) mixRes = l }catch{ if (t === mixTok) mixRes = 'x' }
  if (t === mixTok && mixOn && !$('#q').value.trim()) mixDraw();
}
function mixDraw(){
  const box = $('#results'), sel = MIX.map(item).filter(Boolean), l = Array.isArray(mixRes) ? mixRes.filter(o => mixFree(o) && fMatch(o.it)) : null; if (l && F.sort === 'new') l.sort((a, b) => (b.it.y || 0) - (a.it.y || 0)); l?.splice(36);
  const why = o => o.by.length ? 'wie ' + o.by.slice(0, 2).map(x => x.t).join(' & ') : (o.it.g || []).slice(0, 2).join(', ');
  box.innerHTML = `<div class="mixtop"><div class="mixr">${sel.map(it => `<div class="mixp" data-mixedit>${posterSlot(it, 'gimg')}</div>`).join('')}<button class="mixadd" data-mixedit aria-label="Auswahl ändern">${PLUS}</button></div></div>`
    + (l ? l.length ? `<div class="sec">Passt zu ${esc(mixName(sel))}</div><div class="mgrid">${l.map(o => `<button class="mt" data-mx="${esc(o.it.id)}"><div class="gi">${posterSlot(o.it, 'gimg')}${liked(o.it.id) ? `<i class="gs s-later">${ICON.like}</i>` : ''}</div><b>${esc(o.it.t)}</b><small>${esc(o.it.y || '')} · ${esc(why(o))}</small></button>`).join('')}</div>` : '<p class="muted">Dazu gibt es gerade nichts Neues für dich. Nimm noch einen anderen Film dazu oder lockere den Filter.</p>'
      : mixRes === 'x' ? '<p class="muted">TMDB antwortet gerade nicht. Versuch es gleich nochmal.</p>' : `<div class="sec">Suche, was dazu passt …</div><div class="mgrid">${'<div class="mt"><div class="gi skel"></div></div>'.repeat(9)}</div>`);
  fillPosters(box);
}
$('#results').addEventListener('click', e => {
  if (e.target.closest('[data-mixedit]')){ e.stopPropagation(); $('#fbtn').click(); return }
  const m = e.target.closest('[data-mx]'); if (m){ e.stopPropagation(); openDetail(item(m.dataset.mx), m.querySelector('.gi')) }
}, true);
/* Zuletzt gesucht: Suchwörter {q} und aus der Suche geöffnete Titel {it}, neueste zuerst, nur auf diesem Gerät */
let QH = store.get('fs_qh', []).filter(x => x && (x.q || x.it?.id));
const qKey = x => x.it ? 'i:' + x.it.id : 'q:' + norm(x.q);
function qSave(x){ QH = [x, ...QH.filter(h => qKey(h) !== qKey(x))].slice(0, 20); store.set('fs_qh', QH) }
function renderSearchHome(){
  searchMode();
  const box = $('#results');
  if (mixOn) return mixDraw();
  if (!sOpen){ box.innerHTML = ''; return }
  const l = QH.slice(0, 5); l.forEach(h => { if (h.it && !item(h.it.id)) POOL.set(h.it.id, {...h.it}) });
  box.innerHTML = l.length ? `<div class="sec qhead"><span>Zuletzt gesucht</span><button data-qall>Löschen</button></div><div class="qch">${l.map(h => h.it ? `<button data-qit="${esc(h.it.id)}">${esc(h.it.t)}</button>` : `<button data-q="${esc(h.q)}">${esc(h.q)}</button>`).join('')}</div>` : '';
  fillPosters(box);
}
$('#results').addEventListener('click', e => {
  const i = e.target.closest('[data-qit]'); if (i){ e.stopPropagation(); $('#q').blur(); return openDetail(item(i.dataset.qit), null, true) }
  if (!e.target.closest('[data-qall]')) return; e.stopPropagation(); QH = [];
  store.set('fs_qh', QH); renderSearchHome();
}, true);
$('#results').addEventListener('click', e => {
  const row = e.target.closest('.res'); if (!row) return;
  const it = item(row.dataset.id);
  if (it) qSave({it:slim(it)});
  openDetail(it, null, true);                          // bewertet und gemerkt wird erst im Fenster
});

/* ---------- Detail ---------- */
const SICON = k => ICON[k];
const RB = k => NUM[k] ? pkn(NUM[k]) : ICON[k];                    // kleine Marke auf Postern
const pkRow = k => `<span class="pkr" role="img" aria-label="${NUM[k]} von 5 Popcorns, ${LABEL[k]}">${[1, 2, 3, 4, 5].map(i => `<var class="pk ${i <= NUM[k] ? 'p' + NUM[k] : 'p3 off'}"></var>`).join('')}</span>`;
const castHTML = p => { const c = p.img ? p : {...p, img:PEOPLE[p.n]}; return `<div><i data-actor="${esc(c.n)}" ${c.img ? `style="background-image:url('${esc(c.img)}')" class="ph-on"` : `style="background-color:hsl(${hue(c.n)} 35% 28%)"`}>${c.img ? '' : esc(c.n.split(/\s+/).map(w => w[0]).slice(0, 2).join(''))}</i><span>${esc(c.n)}</span>${c.r ? `<small>${esc(c.r)}</small>` : ''}</div>` };
/* Platzhalter in genau derselben Größe, solange die Besetzung noch lädt (statt erst 3 Leute und dann plötzlich alle) */
const CAST_SKEL = '<div class="castw"><div class="dcast wait" aria-hidden="true">' + '<div><i class="skel"></i><span class="skel"></span></div>'.repeat(6) + '</div></div>';
let detIt = null, detFrom = null;
/* Eine Staffel: fünf Popcorns zum Antippen, vergebene leuchten */
const snPk = v => [1, 2, 3, 4, 5].map(i => `pk ${i <= v ? 'p' + v : 'p3 off'}`);
const snRow = (it, s) => { const v = snOf(it.id, s.n), nm = s.t || 'Staffel ' + s.n;
  return `<div class="snr${v ? ' on' : ''}" data-snr="${s.n}"><div><b>${esc(nm)}</b><small>${s.y} · ${s.e} ${s.e === 1 ? 'Folge' : 'Folgen'}</small></div>
    <span role="group" aria-label="${esc(nm)} bewerten">${snPk(v).map((c, i) => `<button data-snv="${i + 1}" aria-label="${i + 1} von 5 Popcorns" aria-pressed="${v === i + 1}"><i class="emo"><var class="${c}"></var></i></button>`).join('')}</span><button class="snx" data-snx aria-label="Bewertung entfernen"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>` };
const sneHTML = on => on ? '<svg viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19.5 7"/></svg>Fertig' : 'Bearbeiten';
/* pop = schwebendes Fenster (aus der Suche) statt ganzer Seite */
let detRate = null;                             // offen, solange die Bewertungs-Auswahl aufgeklappt ist: klappt sie wieder zu
/* ---------- Eigene Bilder zu einem Film ----------
   S.ph[Film][Bild] = [1 oder 0 = gelöscht, wann] geht mit den Bewertungen in die Cloud. Die Bilder selbst liegen auf dem Gerät (IndexedDB 'ph:…') und,
   wenn supabase/fotos.sql ausgeführt ist, im privaten Ordner des Kontos. Beim Verkleinern fallen Aufnahmeort und Kameradaten weg */
const PH_MAX = 12, PH_URL = new Map();
const phList = id => Object.entries(S.ph?.[id] || {}).filter(([, x]) => x[0]).sort((a, b) => a[1][1] - b[1][1]).map(([p]) => p);
let phQ = store.get('fs_phq', []), phOff = false, phBusy = false;      // noch hoch- oder wegzuräumen: [Bild, 1 = hochladen | 0 = löschen]
const phQSave = () => store.set('fs_phq', phQ);
const phPath = p => `fotos/${AUTH.id}/${p}.jpg`;
async function phApi(path, o = {}){
  const t = await authToken(); if (!t) throw new Error('kein Konto');
  const r = await fetch(SB.url + '/storage/v1/object/' + path, {...o, headers:{apikey:SB.key, Authorization:'Bearer ' + t, ...o.headers}});
  if (!r.ok){ const m = await r.text().catch(() => ''); if (/bucket not found/i.test(m)) phOff = true; const e = new Error('Bild ' + r.status); e.gone = /not.?found/i.test(m); throw e }
  return r;
}
async function phSync(){
  if (!CLOUD || !AUTH || phOff || phBusy) return; phBusy = true;
  try{
    while (phQ.length){
      const [p, up] = phQ[0];
      if (up){ const o = await idb.get('ph:' + p); if (o?.buf) await phApi(phPath(p), {method:'POST', headers:{'Content-Type':o.type, 'x-upsert':'true'}, body:o.buf}) }
      else await phApi(phPath(p), {method:'DELETE'}).catch(e => { if (phOff || !e.gone) throw e });
      phQ = phQ.filter(x => !(x[0] === p && x[1] === up)); phQSave();
    }
  }catch{} finally{ phBusy = false }
}
/* Verkleinern: lange Seite höchstens 1600 px */
function phShrink(f){
  return new Promise((res, rej) => {
    const im = new Image(), u = URL.createObjectURL(f);
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Bild')) };
    im.onload = () => {
      const c = document.createElement('canvas'), k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), x = c.getContext('2d');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? res(b) : rej(new Error('Bild')), 'image/jpeg', .85);
    };
    im.src = u;
  });
}
async function phAdd(id, blobs){
  let n = 0;
  for (const b of blobs){
    const p = [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, '0')).join('');
    await idb.set('ph:' + p, {type:b.type, buf:await b.arrayBuffer()});
    if (!(await idb.get('ph:' + p))?.buf){ toast('Das Bild konnte nicht gespeichert werden – vielleicht ist der Speicher voll'); break }
    ((S.ph ||= {})[id] ||= {})[p] = [1, Date.now() + n++]; phQ.push([p, 1]);
  }
  if (n){ save(); phQSave(); phSync() }
  return n;
}
function phDel(id, p){
  S.ph[id][p] = [0, Date.now()]; save(); idb.set('ph:' + p, null);
  const u = PH_URL.get(p); if (u){ PH_URL.delete(p); u.then(x => x && URL.revokeObjectURL(x)) }
  phQ = phQ.filter(x => x[0] !== p); phQ.push([p, 0]); phQSave(); phSync();
}
function phUrl(p){                                          // vom Gerät, sonst einmal aus dem Konto holen
  if (!PH_URL.has(p)) PH_URL.set(p, (async () => {
    let o = await idb.get('ph:' + p);
    if (!o?.buf && CLOUD && AUTH && !phOff){ const r = await phApi('authenticated/' + phPath(p)); o = {type:'image/jpeg', buf:await r.arrayBuffer()}; idb.set('ph:' + p, o) }
    return o?.buf ? URL.createObjectURL(new Blob([o.buf], {type:o.type})) : null;
  })().catch(() => null).then(u => { if (!u) PH_URL.delete(p); return u }));
  return PH_URL.get(p);
}
const phFill = root => root.querySelectorAll('[data-phi]').forEach(el => { const p = el.dataset.phi; el.removeAttribute('data-phi'); phUrl(p).then(u => { if (u) el.style.backgroundImage = `url("${u}")`; else el.classList.add('miss') }) });
/* Bilder auswählen (Mediathek oder Kamera); ok bekommt sie verkleinert */
document.querySelector('#app').insertAdjacentHTML('beforeend', '<input id="phfile" type="file" accept="image/*" multiple hidden>');
let phOk = null;
function phPick(room, ok){ if (room < 1) return toast(`Mehr als ${PH_MAX} Bilder pro Film gehen nicht`); phOk = {room, ok}; $('#phfile').click() }
$('#phfile').onchange = async e => {
  const o = phOk, l = [...e.target.files].slice(0, o?.room || 0), out = []; e.target.value = ''; if (!o || !l.length) return;
  for (const f of l) try{ out.push(await phShrink(f)) }catch{}
  if (out.length < l.length) toast(l.length > 1 ? 'Nicht alle Bilder ließen sich öffnen' : 'Das Bild lässt sich nicht öffnen – nimm ein anderes');
  if (out.length) o.ok(out);
};
setTimeout(phSync, 6000);

/* ---------- Oben im Film-Fenster wischen: Poster · eigene Bilder ----------
   Nur wenn man zu dem Film eigene Bilder hat, sonst gibt es nichts zu wischen. Der Trailer läuft auf der Poster-Seite. G.p ist die Stelle dazwischen. Auf dem Poster schließt Wischen nach rechts weiterhin das Fenster */
let GAL = null;                                             // {hero, it, s:[Seiten], i, p}
function galSet(G){
  const h = G.hero, was = G.s?.[G.i];
  G.s = ['poster', ...phList(G.it.id)];
  h.querySelector('.dgs').innerHTML = G.s.map((x, i) => x === 'poster' ? '' : `<div class="dgp" data-i="${i}"><i data-phl="${x}"></i><b data-phl="${x}"></b></div>`).join('');
  h.querySelector('.dots').innerHTML = G.s.length < 2 ? '' : G.s.map((x, i) => `<button data-dot="${i}" aria-label="${i ? 'Bild ' + i : 'Poster'}"><i></i></button>`).join('');
  G.i = Math.max(0, G.s.indexOf(was)); galLay(G, G.i);
}
function galLay(G, p){
  G.p = p; const h = G.hero, x = i => (i - p) * 100 + '%', W = h.clientWidth;
  h.querySelector('.dhimg').style.translate = p ? x(0) : '';
  h.querySelectorAll('.dgp').forEach(el => { const i = +el.dataset.i; el.style.translate = x(i); el.style.visibility = Math.abs(i - p) < 1 ? '' : 'hidden';
    if (Math.abs(i - p) <= 1.01) el.querySelectorAll('[data-phl]').forEach(b => { b.dataset.phi = b.dataset.phl; b.removeAttribute('data-phl') }) });
  phFill(h.querySelector('.dgs'));
  const b = h.querySelector('.dtr'); if (b) b.style.translate = p ? -p * W + 'px' : '';
  const v = h.querySelector('.dtv'); if (v) v.style.translate = p ? -p * W + 'px' : '';
  const on = Math.round(p); h.querySelectorAll('.dots button').forEach((d, i) => d.classList.toggle('on', i === on));
}
function galGo(G, i, ani = true){
  i = Math.max(0, Math.min(G.s.length - 1, i)); G.i = i; cancelAnimationFrame(G.raf);
  if (TV && i) trailerOff();                              // weggewischt → Ton aus
  if (!ani || document.hidden) return galLay(G, i);
  const p0 = G.p, t0 = performance.now(), T = 300;
  const step = t => { const k = Math.min(1, Math.max(0, (t - t0) / T)), e = 1 - (1 - k) ** 3; galLay(G, k < 1 ? p0 + (i - p0) * e : i); if (k < 1) G.raf = requestAnimationFrame(step) };
  G.raf = requestAnimationFrame(step);
}
{
  const box = $('#det .dbox'); let g = null, eat = false;
  box.addEventListener('pointerdown', e => {
    eat = false; g = null; const G = GAL; if (!G || !detIt || G.s.length < 2 || e.button > 0 || !e.isPrimary || !e.target.closest('.dhero') || e.target.closest('.drate')) return;
    if (e.pointerType !== 'mouse' && e.clientX - box.getBoundingClientRect().left <= 24) return;      // ganz links am Rand: Fenster schließen
    g = {G, id:e.pointerId, x:e.clientX, y:e.clientY, l:[]};
  });
  box.addEventListener('pointermove', e => {
    if (!g || g.id !== e.pointerId) return; const {G} = g, dx = e.clientX - g.x;
    if (!g.on){
      const dy = Math.abs(e.clientY - g.y); if (Math.max(Math.abs(dx), dy) < 8) return;
      if (Math.abs(dx) <= dy * 1.2 || (dx > 0 && !G.i)) return void (g = null);
      cancelAnimationFrame(G.raf); g.on = true; g.x += Math.sign(dx) * 8; g.p = G.p; try{ box.setPointerCapture(g.id) }catch{}
    }
    const N = G.s.length - 1; let p = g.p - (e.clientX - g.x) / G.hero.clientWidth; p = p < 0 ? p * .3 : p > N ? N + (p - N) * .3 : p;
    g.l.push([e.timeStamp, e.clientX]); if (g.l.length > 5) g.l.shift(); galLay(G, p);
  });
  const up = e => {
    if (!g || g.id !== e.pointerId) return; const {G, on, l} = g; g = null; if (!on) return; eat = true; setTimeout(() => eat = false, 80);
    const a = l[0], v = a && e.timeStamp > a[0] ? (e.clientX - a[1]) / (e.timeStamp - a[0]) : 0, d = G.p - G.i;
    galGo(G, G.i + (Math.abs(d) > .4 || (Math.abs(v) > .25 && Math.sign(-v) === Math.sign(d)) ? Math.sign(d) : 0));
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('click', e => { if (eat){ eat = false; e.stopImmediatePropagation(); e.preventDefault() } }, true);
}
/* ---------- Trailer ----------
   Welche es gibt, weiß TMDB; abgespielt wird im offiziellen YouTube-Player. YouTube wird erst beim Antippen geladen, vorher geht nichts dorthin.
   Das Poster bleibt stehen, bis das Video wirklich läuft, dann blendet es an derselben Stelle ein. Über dem Player liegt nichts von uns (YouTube-Regel). */
/* gespeicherte Antwort; „keiner da“ gilt nur einen Tag (v2: auch in der Originalsprache gesucht) */
const trKnown = it => { const c = TM['v:' + it.id]; return c && (c.list.length || c.v === 2) && Date.now() - c.at < (c.list.length ? 7 : 1) * 864e5 ? c.list : null };
async function trailers(it){
  const known = trKnown(it); if (known) return known;
  if (!S.key) return [];
  // kurzer Aussetzer im Netz → gleich nochmal, sonst fehlt der Play-Button, obwohl es einen Trailer gibt
  const get = async f => { for (let n = 0; ; n++) try{ return await f() }catch(e){ if (/TMDB 404/.test(e.message)) return null; if (n > 1) throw e; await new Promise(r => setTimeout(r, 500 + n * 1200)) } };
  const id = await get(() => tmdbId(it)), base = `/${it.k === 'tv' ? 'tv' : 'movie'}/${id}`;
  const vids = async (lang, path = base) => (await get(() => tmdb(path + '/videos', {include_video_language:lang})))?.results || [];      // höchstens 5 Sprachen auf einmal, den Rest lässt TMDB still weg
  const d = id && await get(() => tmdb(base, {append_to_response:'videos', include_video_language:'de,en,null'})), orig = d?.original_language || 'en';
  const main = v => !v.iso_639_1 || v.iso_639_1 === 'de' || v.iso_639_1 === 'en' || v.iso_639_1 === orig;
  // richtiger Trailer vor Teaser, Deutsch vor Originalsprache und Englisch, offizielle zuerst; Sonderfassungen und spätere Staffeln nach hinten
  const pts = v => (v.type === 'Trailer' ? 4 : 0) + (v.iso_639_1 === 'de' ? 3 : 0) + (v.official ? 1 : 0)
    - (/audiodes|audio desc|gebärden|sign language|red ?band|tv.?spot|imax|re.?release|anniversary|jubiläum/i.test(v.name) ? 3 : 0) - (/(staffel|season)\s*0*([2-9]|\d\d)\b/i.test(v.name) ? 1.5 : 0);
  const pick = l => { const all = (l || []).filter(v => v.site === 'YouTube' && /^(Trailer|Teaser)$/.test(v.type) && /^[\w-]{11}$/.test(v.key)), m = all.filter(main);
    return (m.length ? m : all).map(v => ({key:v.key, p:pts(v)})).sort((a, b) => b.p - a.p).slice(0, 4).map(v => v.key) };      // andere Sprachen nur, wenn es sonst keinen gibt
  // Deutsch und Englisch → Originalsprache → bei Serien an der ersten Staffel → irgendeine andere Sprache
  let list = pick(d?.videos?.results);
  if (d && !list.length && orig !== 'de' && orig !== 'en') list = pick(await vids(orig));
  if (d && !list.length && it.k === 'tv') list = pick(await vids('de,en,null,' + orig, base + '/season/1'));
  if (d && !list.length) list = pick((await Promise.all(['es,fr,it,pt,tr', 'ja,ko,zh,hi,ru', 'pl,nl,ar,sv,uk'].map(l => vids(l)))).flat());
  TM['v:' + it.id] = {at:Date.now(), list, v:2}; saveTM();
  return list;
}
const YT = 'https://www.youtube-nocookie.com';
let TV = null;                                           // laufender Trailer: {hero, list, i, f = Player}
function trailerOn(hero, list){
  trailerOff();
  const w = document.createElement('div'); w.className = 'dtv';                 // Video und darunter das X zurück zum Poster, beide kommen und gehen zusammen
  w.innerHTML = '<div class="dtvb"></div><button class="dtx" data-trailer aria-label="Zurück zum Poster"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg></button>';
  hero.querySelector('.dhtxt').before(w);
  hero.classList.add('play'); TV = {hero, list, i:0, w, b:w.firstChild}; tvLoad();
}
/* Video läuft → aus dem Unsichtbaren einblenden, das Poster verschwindet dahinter */
function tvShow(t){
  if (TV !== t || t.hero.classList.contains('show')) return;
  t.hero.classList.add('show'); t.hero.closest('.dbox').scrollTo({top:0, behavior:'smooth'});
}
function tvLoad(){
  const t = TV, k = t.list[t.i];
  if (!k){                                               // keiner lässt sich hier abspielen (gesperrt oder gelöscht)
    t.b.innerHTML = `<p>Der Trailer lässt sich hier nicht abspielen.<a href="https://www.youtube.com/watch?v=${t.list[0]}" target="_blank" rel="noopener">Auf YouTube ansehen</a></p>`; t.f = null; return tvShow(t);
  }
  const f = t.f = document.createElement('iframe');
  f.title = 'Trailer'; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';      // ohne Absender-Adresse spielt YouTube nichts ab
  f.src = `${YT}/embed/${k}?autoplay=1&playsinline=1&rel=0&hl=de&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  // Player nach Fehlern und Ende fragen, bis er antwortet
  let n = 0; const ask = () => { if (TV !== t || t.f !== f || t.heard === f || n++ > 20) return;
    for (const m of [{event:'listening', id:1, channel:'widget'}, {event:'command', func:'addEventListener', args:['onError'], id:1, channel:'widget'}]) f.contentWindow?.postMessage(JSON.stringify(m), YT);
    setTimeout(ask, 300) };
  f.onload = () => { ask(); setTimeout(() => { if (t.f === f) tvShow(t) }, 2500) };      // startet es nicht von allein (iPhone, Werbung), den Player trotzdem zeigen
  t.b.replaceChildren(f);
}
addEventListener('message', e => {
  const t = TV; if (!t?.f || e.origin !== YT || e.source !== t.f.contentWindow) return;
  let m; try{ m = JSON.parse(e.data) }catch{ return }
  t.heard = t.f;
  if (m.event === 'onError'){ t.i++; tvLoad() }          // gesperrt oder gelöscht → nächster
  else if (m.info?.playerState === 1) tvShow(t);
  else if (m.event === 'infoDelivery' && m.info?.playerState === 0 && !document.fullscreenElement) trailerOff();      // zu Ende → Poster wieder da
});
function trailerOff(){
  const t = TV; if (!t) return; TV = null;
  const seen = t.hero.classList.contains('show');
  t.hero.classList.remove('show'); t.b.replaceChildren();      // Ton sofort aus
  const end = () => { t.w.remove(); if (TV?.hero !== t.hero) t.hero.classList.remove('play') };
  if (seen && t.hero.isConnected) setTimeout(end, 350); else end();
}
/* Bei „Für dich“ wächst die ganze Seite aus dem Poster der Karte, wie in den Listen */
const fyPic = id => [...$$('#fy .fyc')].find(c => c.dataset.id === id && +c.dataset.i === fyIdx)?.querySelector('.pwrap :is(.poster,.ph)') || null;
let opTok = 0;
async function openDetail(it, from, pop){
  if (!it) return;
  const tok = ++opTok; heat(it);
  if (HOT && !hotFor(it)){ await Promise.race([HOT.p, new Promise(f => setTimeout(f, 180))]); if (tok !== opTok) return }      // fast immer schon fertig; kurz warten ist besser als ein Poster, das vor den Augen umspringt
  heroAlt = !!(altOf(it) && hotFor(it));
  winGo?.();
  if (cur === 'fuerdich') fyLook.add(it.id);
  $('#det').classList.toggle('goldf', !!isFav(it.id));      // Lieblingsfilm oder -serie: Fenster in Gold
  detIt = it; detFrom = from && from.isConnected ? from : null; detPush();
  detRate = null;
  const inRecent = cur === 'profil' && profTab === 'recent' && !allMode;      // von „Zuletzt“ aus geöffnet → dort auch wieder herausnehmbar
  let rateOpen = false, full = false, dd = detailsKnown(it), loading = !dd, castShown = 40, castX = 0, castBusy = false, tvList = [], snAll = false, snEd = false, im = imKnown(it, dd);
  /* Überall gleich: goldener Knopf „Bewerten“ + Watchlist. Nur beim Bewerten neuer Filme stehen die Stufen (mit „Nicht gesehen“) direkt da. */
  const STAR = '<svg viewBox="0 0 24 24"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';
  const statusHTML = () => {
    const s = st(it.id), seen = WATCH(s);
    const row = (opts, cls) => `<div class="drate ${cls}">${opts.map(k => `<button class="r-${k} ${s===k?'on':''}" data-s="${k}"${NUM[k] ? ` aria-label="${NUM[k]} von 5, ${LABEL[k]}"` : ''}>${SICON(k)}${NUM[k] ? '' : `<small>${LABEL[k]}</small>`}</button>`).join('')}</div>`;
    if (cur === 'entdecken' && !s) return row(['notseen', ...RATE5], 'six');
    if (rateOpen) return row(RATE5, 'gold') + (seen ? '<button class="lnk dclr" data-s="">Bewertung entfernen</button>' : '');
    if (seen) return `<div class="dstat"><span class="spill r${NUM[s]}">${pkRow(s)}</span><button class="chg" data-rateopen>Ändern</button></div>`;
    return `<div class="dwl"><button class="dgold" data-rateopen>${STAR}Bewerten</button>${liked(it.id)
      ? '<button class="dunwl" data-unwl><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>Aus Watchlist entfernen</button>'
      : `<button class="dunwl add" data-addwl>${ICON.like}Zur Watchlist</button>`}</div>`;
  };
  const setRate = on => { rateOpen = on; detRate = on ? () => setRate(false) : null; drawStatus() };
  const drawStatus = () => { const b = box.querySelector('.dst'); b.innerHTML = statusHTML(); b.firstElementChild.animate([{opacity:0, transform:'translateY(10px) scale(.96)'}, {opacity:1, transform:'none'}], {duration:260, easing:'cubic-bezier(.2,.9,.3,1.1)'}) };
  const draw = () => {
    const d = dd; snSplit(it, d?.seas);
    const ms = it.f ? members(it).filter(m => m.id !== it.id).sort((x,y) => (x.n||99)-(y.n||99) || (x.y||0)-(y.y||0)).slice(0, 12) : [];
    const wait = loading && !d;
    const castL = d?.castFull?.length ? d.castFull : (it.a || []).map(n => ({n}));
    const castN = Math.max(castL.length, d?.castN || 0);
    return `<button class="dx" data-close aria-label="Schließen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <div class="dhero" data-drag>
        <div class="dhbg"></div><div class="dhimg">${heroSlot(it)}</div><div class="dgs"></div><div class="dots"></div>
        <button class="dtr" data-trailer aria-label="Trailer abspielen"><svg viewBox="0 0 24 24"><path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.6-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6z"/></svg></button>
        <div class="dhtxt">
          <div class="dkick">${isNew(it)?'<span class="tag neu">Neu</span>':''}<span class="dkt">${esc(typeName(it))} · ${esc(it.y||'')}${(it.g||[]).length ? ' · ' + it.g.slice(0,2).map(esc).join(', ') : ''}</span>${imHTML(im)}</div>
          <h3 id="dett">${esc(it.t)}</h3>
          <div class="dst">${statusHTML()}</div>
        </div>
      </div>
      <div class="dmid">
        ${wait && !it.p ? '<p class="dplot short pskel" aria-hidden="true"><i class="skel"></i><i class="skel"></i><i class="skel"></i></p>' : `<p class="dplot ${full?'full':''}" data-plot>${esc(plotOf(it))}</p>`}
        ${wait ? '<h4>Besetzung</h4>' + CAST_SKEL : castL.length ? `<h4>Besetzung${castN > 1 ? ` <small>${castN}</small>` : ''}</h4><div class="castw"><div class="dcast">${castL.slice(0, castShown).map(castHTML).join('')}</div><button class="cnext" data-castnext aria-label="Weitere Schauspieler"><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button></div>` : ''}
        ${(isWatched(it.id) && S.r[it.id].w > 0) || phList(it.id).length ? `<h4>Deine Bilder</h4><div class="phrow">${phList(it.id).map(p => `<div><button class="phi" data-phi="${p}" data-phgo="${p}" aria-label="Bild ansehen"></button><button class="phx" data-phx="${p}" aria-label="Bild löschen">${XS}</button></div>`).join('')}<button class="pha" data-phadd aria-label="Bild hinzufügen">${PLUS}</button></div>` : ''}
        ${inRecent && S.r[it.id]?.w > 0 ? `<button class="dunrec" data-unrec><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/></svg>Aus „Zuletzt“ entfernen</button>` : ''}
        ${it.k === 'tv' && d?.seas?.length ? `<h4 class="snh">Staffeln${d.seas.length > 1 ? ` <small>${d.seas.length}</small>` : ''}<button class="sne${snEd ? ' on' : ''}" data-sne${hasSn(it.id) ? '' : ' hidden'}>${sneHTML(snEd)}</button></h4><div class="sns${snEd ? ' edit' : ''}">${(snAll || d.seas.length <= 6 ? d.seas : d.seas.slice(0, 5)).map(s => snRow(it, s)).join('')}${snAll || d.seas.length <= 6 ? '' : `<button class="snm" data-snall>Alle ${d.seas.length} Staffeln zeigen</button>`}</div>` : ''}
        ${ms.length ? `<h4>Aus der Reihe</h4><div class="drow">${ms.map(m => `<button class="dri" data-open="${esc(m.id)}">${posterSlot(m,'th')}<span>${esc(m.t)}</span>${st(m.id) ? `<em class="gs s-${st(m.id)}">${RB(st(m.id))}</em>` : ''}</button>`).join('')}</div>` : ''}
        ${kinoWort(d) ? `<h4>${kinoWort(d)}</h4><div class="kinos">${kinoList(d, it).map(k => `<a href="${esc(k.url || jwSearch(it))}" target="_blank" rel="noopener">${TICKET}${esc(k.n)}</a>`).join('')}</div>` : ''}
        ${d && !(kinoWort(d) && noProv(d)) ? `<h4>Streaming</h4>${provHTML(d, it) || provFallback(it)}` : ''}
      </div>`;
  };
  const box = $('#detc'), det = $('#det'), dbox = $('#det .dbox');
  /* Der Play-Button ist sofort da und lädt, solange gesucht wird. Gibt es keinen Trailer, verschwindet er. Schon beim Laden angetippt → startet, sobald er gefunden ist.
     Ohne Netz bleibt er stehen und sucht beim Antippen nochmal */
  let tvWant = false, tvBusy = false;
  const tvFind = async tap => {
    if (tap) tvWant = true;
    if (tvBusy) return;
    const b = box.querySelector('.dtr'), now = trKnown(it);
    if (now){ tvList = now; b.hidden = !now.length; return }
    tvBusy = true; b.classList.add('wait'); b.setAttribute('aria-busy', 'true');
    const l = await trailers(it).catch(() => null);
    tvBusy = false; if (!b.isConnected || detIt !== it) return;
    b.classList.remove('wait'); b.removeAttribute('aria-busy');
    if (!l){ tvWant = false; return }
    tvList = l;
    if (!l.length){ b.classList.add('none'); setTimeout(() => b.hidden = true, 260) }
    else if (tvWant && !TV) trailerOn(G.hero, l);
    tvWant = false;
  };
  const G = {it, i:0, p:0};
  const paint = () => { GAL = null; trailerOff(); box.innerHTML = draw(); fillPosters(box); setupHero(box); G.hero = box.querySelector('.dhero'); GAL = G; galSet(G); syncMid() };
  const phAgain = to => { if (detIt !== it) return; paintMid(); galSet(G); if (to){ dbox.scrollTo({top:0, behavior:'smooth'}); galGo(G, G.s.indexOf(to)) } };
  /* Nachgeladenes nur unten einsetzen – das große Poster bleibt unberührt stehen */
  const paintMid = () => {
    const t = document.createElement('template'); t.innerHTML = draw();
    const m = box.querySelector('.dmid'), was = !!m.querySelector('.dcast.wait');
    m.innerHTML = t.content.querySelector('.dmid').innerHTML; fillPosters(m); syncMid();      // Rahmen bleibt stehen, damit eine laufende Animation weiterläuft
    if (was) m.querySelector('.dcast')?.animate([{opacity:0}, {opacity:1}], {duration:220, easing:'ease-out'});
  };
  /* Misst, sobald die Besetzung wirklich zu sehen ist: Beim Aufbauen ist das Fenster noch versteckt und alles 0 breit, dann bliebe der Pfeil weg */
  const castRO = new ResizeObserver(es => es.forEach(e => castSync(e.target)));
  const syncMid = () => {
    fillActors(box); phFill(box);
    const pl = box.querySelector('[data-plot]');
    if (pl && !full && pl.scrollHeight <= pl.clientHeight + 2) pl.classList.add('short');
    const cb = box.querySelector('.dcast');
    if (cb && !cb.classList.contains('wait')){ cb.scrollLeft = castX; cb.onscroll = () => { castX = cb.scrollLeft; castSync(cb) }; castRO.disconnect(); castRO.observe(cb) }
  };
  /* Besetzung: hinten wachsen immer mehr Leute nach; der Pfeil verschwindet erst ganz am Ende */
  const castSync = cb => {
    if (!cb.clientWidth || !cb.isConnected) return;
    const list = dd?.castFull || [], near = cb.scrollLeft + cb.clientWidth > cb.scrollWidth - 1200;
    const add = () => { const l = dd?.castFull || []; if (castShown >= l.length || !cb.isConnected) return; cb.insertAdjacentHTML('beforeend', l.slice(castShown, castShown + 20).map(castHTML).join('')); castShown += 20; fillActors(cb) };
    if (near && castShown < list.length) add();
    else if (near && dd && list.length < (dd.castN || 0) && !castBusy){
      castBusy = true;
      jwInfo(it, true).then(j => { if (j?.cast?.length > list.length){ castShown = Math.min(castShown, list.length); dd.castFull = castPics(j.cast, list); warmCast(dd.castFull, () => detIt === it); add() } if (j) dd.castN = dd.castFull.length }).catch(() => { dd.castN = list.length }).finally(() => { castBusy = false; if (cb.isConnected) castSync(cb) });
    }
    const end = cb.scrollLeft + cb.clientWidth >= cb.scrollWidth - 6 && castShown >= (dd?.castFull?.length || 0) && !castBusy;
    cb.nextElementSibling.classList.toggle('off', end);
  };
  box.onclick = e => {
    if (e.target.closest('[data-close]')) return closeDetail();
    if (e.target.closest('[data-trailer]')) return TV ? trailerOff() : tvList.length ? trailerOn(G.hero, tvList) : tvFind(true);
    if (e.target.closest('[data-unrec]')) return confirmBox({title:'Aus „Zuletzt“ entfernen?', text:`„${it.t}“ bleibt mit deiner Bewertung in der Sammlung.`, yes:'Entfernen', no:'Abbrechen', ok(){ if (detIt === it) closeDetail(0, null, true); markSeen(it, false) }});
    const dot = e.target.closest('[data-dot]'); if (dot) return galGo(G, +dot.dataset.dot);
    if (e.target.closest('[data-phadd]')) return phPick(PH_MAX - phList(it.id).length, async l => { if (await phAdd(it.id, l)) phAgain(phList(it.id).at(-1)) });
    const px = e.target.closest('[data-phx]'); if (px) return confirmBox({title:'Bild löschen?', text:'Es verschwindet auf allen deinen Geräten.', yes:'Löschen', no:'Abbrechen', ok(){ phDel(it.id, px.dataset.phx); phAgain() }});
    const pt = e.target.closest('[data-phgo]'); if (pt){ dbox.scrollTo({top:0, behavior:'smooth'}); return galGo(G, G.s.indexOf(pt.dataset.phgo)) }
    if (e.target.closest('[data-rateopen]')) return setRate(true);
    if (e.target.closest('[data-addwl]')){
      galGo(G, 0, false);
      const from = cur === 'suche' && posterBox(box.querySelector('.dhimg'), it); setLike(it, true); buzz();
      if ((pop || cur === 'fuerdich') && !from) return flyWindow(it, () => likeChanged(it));      // „Für dich“: das ganze Fenster springt ins Profil
      if (!from){ drawStatus(); return likeChanged(it) }
      closeDetail(0, null, true); return flySeen(it, 'like', from, () => likeChanged(it));      // aus der Suche: Film fliegt ins Profil
    }
    if (e.target.closest('[data-unwl]')) return askUnlike(it, () => { if (cur === 'profil' && detIt === it) closeDetail(); else if (detIt === it) drawStatus() });
    if (e.target.closest('[data-castnext]')){ const c = box.querySelector('.dcast'); return c.scrollBy({left:c.clientWidth * .8, behavior:'smooth'}) }
    if (e.target.closest('[data-snall]')){ snAll = true; return paintMid() }
    const snMode = on => { snEd = on; const b = box.querySelector('.sne'); b.hidden = !hasSn(it.id); b.classList.toggle('on', on); b.innerHTML = sneHTML(on); box.querySelector('.sns').classList.toggle('edit', on) };
    if (e.target.closest('[data-sne]')) return snMode(!snEd);
    const sr = e.target.closest('[data-snr]');
    if (sr){
      const p = e.target.closest('[data-snv]'), x = e.target.closest('[data-snx]'); if (!p && !x) return;
      // schon bewertet: ändern nur über „Bearbeiten“ (der Knopf macht kurz auf sich aufmerksam)
      if (!snEd && snOf(it.id, sr.dataset.snr)) return void box.querySelector('.sne').animate([{transform:'none'}, {transform:'scale(1.12)'}, {transform:'none'}], {duration:300, easing:'ease-out'});
      const v = p ? +p.dataset.snv : 0;
      if (p) burst(p, RATE5[v - 1]);
      setSn(it, sr.dataset.snr, v); sr.classList.toggle('on', !!v);
      const cl = snPk(v); sr.querySelectorAll('[data-snv]').forEach((b, i) => { b.querySelector('var').className = cl[i]; b.setAttribute('aria-pressed', v === i + 1) });      // nur umfärben, die Zeile bleibt stehen
      snMode(snEd && hasSn(it.id));
      return;
    }
    if (e.target.closest('a[href]')) return;
    const o = e.target.closest('[data-open]'); if (o) return openDetail(item(o.dataset.open), null, pop);
    if (e.target.closest('[data-plot]')){ full = !full; e.target.closest('[data-plot]').classList.toggle('full', full); return }
    const b = e.target.closest('[data-s]'); if (!b) return;
    const now = b.dataset.s || null;
    const next = now;                                  // gleiche Bewertung nochmal = bleibt; löschen nur über „Bewertung entfernen“
    if (GAL) galGo(GAL, 0, false);
    const fresh = isFresh(it, next), from = fresh && posterBox(box.querySelector('.dhimg'), it);
    burst(b, next); setStatus(it, next, fresh);
    cleanDeck(); if (cur === 'entdecken') fillDeck();
    closeDetail(0, null, fresh);
    const fc = cur === 'fuerdich' && WATCH(next) && recs[fyIdx]?.it.id === it.id && $(`#fy .fyc[data-i="${fyIdx}"]`);
    if (fc) return fyRated(it, next, fc, fresh && flySeen(it, next, from));
    if (fresh) return flySeen(it, next, from, refreshView).then(() => afterRate(it, next));
    refreshView();
    if (next) afterRate(it, next);
  };
  paint();
  tvFind();
  dbox.scrollTop = 0; dragReset();
  /* Unter dem großen Poster liegt schon die kleine Fassung, die man gerade angetippt hat: gleicher Ausschnitt, also kein Ruck, wenn das scharfe Bild da ist */
  { const w = box.querySelector('.dhimg'), im = w.querySelector('img.ld:not(.ok)'), raw = posterKnown(it), t = detFrom?.matches('img') ? detFrom : detFrom?.querySelector('img');
    const hot = im && hotFor(it), u = im && (hot?.u || (t?.complete && t.naturalWidth && t.currentSrc) || (isHQ(raw) && smallImg(raw, cur === 'fuerdich')));
    if (u){ w.classList.add('pre'); w.style.backgroundImage = `url("${u}")`; if (hot) im.classList.add('ok') } }
  det.hidden = false; det.classList.remove('closing', 'zoom');
  dbox.scrollTop = 0;                                    // erst jetzt: Solange das Fenster versteckt ist, ignoriert der Browser das, und die Stelle vom vorigen Film bliebe
  det.classList.toggle('pop', !!pop);
  const grow = pop ? null : zoomDetail(detFrom, true);
  if (!grow) void det.offsetWidth;
  det.classList.add('on');
  // Schauspieler, deutscher Plot (und mit TMDB: Anbieter) nachladen
  try{
    titleIds(it);
    const warm = d => warmCast(d?.castFull, () => detIt === it);
    warm(dd);
    const sig = d => JSON.stringify([d?.castFull?.slice(0, castShown), d?.castN, d?.provs, d?.seas, it.p]), old = sig(dd);
    // erst das Poster fertig aufziehen, dann neu zeichnen (sonst ruckelt es) – der Text darunter taucht erst danach auf
    const [d] = await Promise.all([details(it).then(d => (warm(d), d)).catch(() => null), grow && new Promise(f => setTimeout(f, 360))]);
    if (detIt === it && !isHQ($('#detc .dhimg img')?.src)) freshPoster($('#detc'), it, 'xl');      // ein scharfes Poster nie vor den Augen austauschen
    if (detIt !== it || !$('#det').classList.contains('on')) return;
    loading = false; if (d) dd = {...d};
    if (sig(dd) !== old || box.querySelector('.dcast.wait')) paintMid();           // nichts Neues → nichts anfassen
    if (it.k === 'movie'){ const n = members(it).length; tmdbCollection(it).then(() => { if (detIt === it && members(it).length !== n) paintMid() }).catch(() => {}) }
    const v = await imdbNote(it, dd);
    if (detIt === it && v && v !== im){ im = v; const k = box.querySelector('.dkick'); k.querySelector('.imdb')?.remove(); k.insertAdjacentHTML('beforeend', imHTML(v)); k.lastElementChild.animate([{opacity:0}, {opacity:1}], {duration:250, easing:'ease-out'}) }
  }catch{}
}
/* Großes Poster oben: scharfe Bilder füllen alles, kleine Bilder schweben scharf über einer unscharfen Version
   (statt sie hochzuskalieren und matschig zu machen) */
/* Watchlist im Fenster geändert → Seite dahinter anpassen (Suche: nur die eine Zeile, nicht neu suchen) */
function likeChanged(it){
  if (cur !== 'suche') return refreshView();
  if (mixOn && !$('#q').value.trim()) return mixDraw();
  $$('#results .res').filter(r => r.dataset.id === it.id).forEach(r => { r.outerHTML = resRow(it) });
  fillPosters($('#results'));
}
const askUnlike = (it, then) => confirmBox({title:'Bist du sicher?', text:`„${it.t}“ wird aus deiner Watchlist entfernt.`, yes:'Ja, entfernen', no:'Nein', ok(){ setLike(it, false); then?.(); likeChanged(it) }});
/* ---------- Menü wie bei iOS ----------
   Geht schon beim Drücken auf. Kurz tippen: bleibt offen. Gedrückt halten, zum Eintrag ziehen und loslassen: wählt ihn direkt. */
document.querySelector('#app').insertAdjacentHTML('beforeend', '<div id="imenu" class="imenu" hidden><div class="imbox" role="menu"></div></div>');
let MENU = null, menuHideT = 0;
function drawMenu(){
  const l = MENU.items();
  MENU.list = l;
  $('#imenu .imbox').innerHTML = l.map((x, i) => x.gap ? '<hr>' : x.head ? `<h6>${esc(x.head)}</h6>`
    : `<button data-mi="${i}" role="${x.on === undefined ? 'menuitem' : 'menuitemcheckbox'}"${x.on === undefined ? '' : ` aria-checked="${!!x.on}"`} class="${x.danger ? 'bad' : ''}">${x.on === undefined ? '' : '<svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19.5 7"/></svg>'}<span>${x.html || esc(x.label)}</span>${x.hint !== undefined ? `<small>${esc(x.hint)}</small>` : ''}${x.icon ? `<i>${x.icon}</i>` : x.dot ? `<u style="background:${x.dot}"></u>` : x.svg ? `<svg viewBox="0 0 24 24">${x.svg}</svg>` : ''}</button>`).join('');
}
function openMenu(anchor, items, cls){
  if (MENU) closeMenu();
  const m = $('#imenu'), b = m.firstElementChild, a = $('#app').getBoundingClientRect(), r = anchor.getBoundingClientRect();
  clearTimeout(menuHideT);
  MENU = {items, anchor, cls}; m.hidden = false; m.classList.remove('on'); b.style.maxHeight = ''; drawMenu(); b.scrollTop = 0;
  // unter dem Knopf, bei zu wenig Platz darüber; ausgerichtet an der Seite, auf der der Knopf sitzt
  const under = a.bottom - r.bottom - 20, over = r.top - a.top - 20, up = b.offsetHeight > under && over > under, right = r.left + r.width / 2 > a.left + a.width / 2;
  b.style.maxHeight = Math.min(a.height * .62, up ? over : under) + 'px';
  const x = right ? r.right - a.left - b.offsetWidth : r.left - a.left;
  b.style.left = Math.max(10, Math.min(a.width - b.offsetWidth - 10, x)) + 'px';
  b.style.top = (up ? r.top - a.top - b.offsetHeight - 8 : r.bottom - a.top + 8) + 'px';
  b.style.transformOrigin = `${right ? 'calc(100% - 36px)' : '36px'} ${up ? '100%' : '0'}`;
  anchor.classList.add(cls || 'mopen'); void b.offsetWidth; m.classList.add('on');
}
function closeMenu(){
  if (!MENU) return; MENU.anchor.classList.remove(MENU.cls || 'mopen'); MENU = null;
  const m = $('#imenu'); m.classList.remove('on'); menuHideT = setTimeout(() => m.hidden = true, 240);
}
function pickMenu(b){
  const x = MENU?.list[b?.dataset.mi]; if (!x) return;
  if (!x.keep) closeMenu();
  x.act();
  if (x.keep && MENU){ const box = $('#imenu .imbox'), t = box.scrollTop; drawMenu(); box.scrollTop = t }
}
const menuAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('#imenu [data-mi]') || null;
/* Finger bleibt nach dem Öffnen liegen und wandert ins Menü */
function menuDrag(id){
  let hit = null, moved = false;
  const mv = e => { if (e.pointerId !== id) return; const n = menuAt(e); if (n) moved = true; if (n !== hit){ hit?.classList.remove('hi'); hit = n; hit?.classList.add('hi') } };
  const end = e => { if (e.pointerId !== id) return; removeEventListener('pointermove', mv, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true);
    hit?.classList.remove('hi'); if (e.type === 'pointerup' && moved && hit) pickMenu(hit) };
  addEventListener('pointermove', mv, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
}
function menuButton(btn, items){
  btn.addEventListener('pointerdown', e => { if (e.button > 0) return; openMenu(btn, items); menuDrag(e.pointerId) });
  btn.addEventListener('click', e => { if (!e.detail) openMenu(btn, items) });      // Tastatur
}
$('#imenu').addEventListener('pointerdown', e => { if (e.target.id === 'imenu') closeMenu() });
$('#imenu .imbox').addEventListener('click', e => { const b = e.target.closest('[data-mi]'); if (b) pickMenu(b) });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && MENU){ e.stopImmediatePropagation(); closeMenu() } }, true);
function longPress(box, sel, items){
  let t = 0, x = 0, y = 0, eat = false;
  const stop = () => clearTimeout(t);
  const go = (el, id) => { stop(); if (MENU) return; const l = items(el); if (!l) return; eat = true; navigator.vibrate?.(12); openMenu(el, () => l, 'mlift'); if (id !== undefined) menuDrag(id) };
  box.addEventListener('pointerdown', e => { eat = false; stop(); const el = e.target.closest(sel); if (!el || e.button > 0) return; x = e.clientX; y = e.clientY; t = setTimeout(() => go(el, e.pointerId), 430) });
  box.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 9) stop() });
  ['pointerup', 'pointercancel', 'scroll'].forEach(n => box.addEventListener(n, stop, {passive:true}));
  box.addEventListener('contextmenu', e => { const el = e.target.closest(sel); if (!el) return; e.preventDefault(); go(el) });
  box.addEventListener('click', e => { if (eat && e.detail){ eat = false; e.stopImmediatePropagation(); e.preventDefault() } }, true);
}
/* Blätter von unten: am Griff oder Titel nach unten ziehen schließt sie (wie bei iOS), nach oben federt es nur */
function sheetDrag(box, handle, close){
  let d = null;
  box.addEventListener('pointerdown', e => { if (e.button > 0 || !e.target.closest(handle) || e.target.closest('button,a,input')) return; d = {id:e.pointerId, y:e.clientY, dy:0, t:e.timeStamp, ly:e.clientY, v:0}; box.setPointerCapture(e.pointerId); box.style.transition = 'none' });
  box.addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; const dt = Math.max(1, e.timeStamp - d.t); d.v = d.v * .5 + (e.clientY - d.ly) / dt * .5; d.t = e.timeStamp; d.ly = e.clientY;
    d.dy = e.clientY - d.y; if (d.dy < 0) d.dy *= .12; box.style.transform = `translateY(${d.dy}px)` });
  const end = e => { if (!d || e.pointerId !== d.id) return; const g = d; d = null; box.style.transition = '';
    const out = e.type === 'pointerup' && (g.dy > box.offsetHeight * .3 || (g.dy > 24 && g.v > .5));
    void box.offsetWidth; box.style.transform = out ? 'translateY(105%)' : ''; if (out){ close(); setTimeout(() => box.style.transform = '', 450) } };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
}
/* Kleine Sicherheitsfrage: Nein / Ja */
document.querySelector('#app').insertAdjacentHTML('beforeend', '<div id="cfm" class="cfm" hidden><div class="cfbox" role="alertdialog" aria-modal="true" aria-labelledby="cft"><h3 id="cft"></h3><p></p><div><button data-c="no"></button><button data-c="yes"></button></div></div></div>');
let CFM = null;
function confirmBox(o){
  const c = $('#cfm'); CFM = o;
  c.querySelector('h3').textContent = o.title; c.querySelector('p').textContent = o.text;
  c.querySelector('[data-c=no]').textContent = o.no; c.querySelector('[data-c=yes]').textContent = o.yes;
  c.hidden = false; void c.offsetWidth; c.classList.add('on'); c.querySelector('[data-c=no]').focus({preventScroll:true});
}
function closeConfirm(yes){
  const o = CFM; if (!o) return; CFM = null;
  const c = $('#cfm'); c.classList.remove('on'); setTimeout(() => { if (!CFM) c.hidden = true }, 220);
  if (yes) o.ok();
}
$('#cfm').onclick = e => { const b = e.target.closest('[data-c]'); if (b) closeConfirm(b.dataset.c === 'yes'); else if (e.target.id === 'cfm') closeConfirm(false) };
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (CFM){ e.stopImmediatePropagation(); closeConfirm(false) } else if (detRate && detIt){ e.stopImmediatePropagation(); detRate() } }, true);
/* Bewertungs-Auswahl offen und daneben getippt → nur die Auswahl zuklappen */
$('#det').addEventListener('click', e => {
  if (!detRate || !detIt || e.target.closest('.drate,.dclr,[data-close]')) return;
  e.stopPropagation(); e.preventDefault(); detRate();
}, true);
function setupHero(box){
  const hero = box.querySelector('.dhero'), wrap = box.querySelector('.dhimg'); if (!hero || !wrap) return;
  const go = () => {
    const img = wrap.querySelector('img.poster'); if (!img) return false;
    const apply = () => {
      const bg = hero.querySelector('.dhbg'); if (bg) bg.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
      hero.classList.toggle('hq', img.naturalWidth >= 580);
      hero.classList.add('ready');
    };
    if (img.complete && img.naturalWidth) apply(); else img.addEventListener('load', apply, {once:true});
    return true;
  };
  if (!go()){ const mo = new MutationObserver(() => { if (go()) mo.disconnect() }); mo.observe(wrap, {childList:true, subtree:true}) }
}
/* Fotos der Schauspieler: Wikipedia-Bild (ohne Schlüssel), mit TMDB aus deren Datenbank */
const PEOPLE = store.get('fs_people', {});
const actRun = new Map(); let peT = 0;
const actorImg = name => { if (name in PEOPLE) return Promise.resolve(PEOPLE[name]); if (!actRun.has(name)) actRun.set(name, actorFind(name).finally(() => actRun.delete(name))); return actRun.get(name) };
async function actorFind(name){
  let u = null, off = false;
  for (const base of ['https://de.wikipedia.org', 'https://en.wikipedia.org']){
    try{
      const r = await fetch(base + '/api/rest_v1/page/summary/' + encodeURIComponent(name.replace(/ /g,'_')));
      if (!r.ok) continue;
      const j = await r.json();
      if (j.type === 'disambiguation') continue;
      if (!/schauspiel|actor|actress|regisseur|director|comedian|musiker|rapper|sänger|singer|moderator|model|synchron|voice/i.test((j.description||'') + ' ' + (j.extract||'').slice(0,200))) continue;
      u = j.thumbnail?.source || null; if (u) break;
    }catch{ off = true }
  }
  if (!u && off) return null;                              // kein Netz: nicht als „hat kein Foto“ merken
  PEOPLE[name] = u; clearTimeout(peT); peT = setTimeout(() => store.set('fs_people', PEOPLE), 400);
  return u;
}
const actIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting){ actIO.unobserve(e.target); loadActor(e.target) } }), {rootMargin:'200px'}) : null;
function loadActor(el){
  actorImg(el.dataset.actor).then(u => {
    if (!u) return;
    const img = new Image(); img.onload = () => { el.style.backgroundImage = `url("${u}")`; el.textContent = ''; el.classList.add('ph-on') }; img.src = u;
  });
}
/* Film geöffnet → alle Fotos der Besetzung gleich im Hintergrund laden, von vorne nach hinten und höchstens sechs auf einmal.
   Bis man unten ankommt und durchwischt, liegen sie schon bereit. go() = Film ist noch offen */
const castKeep = new Map();                                // hält die geladenen Bilder im Speicher
function warmCast(list, go){
  if (!list?.length) return;
  const q = list.slice(0, 80); let i = 0;
  const next = async () => {
    while (i < q.length && go()){
      const p = q[i++], u = p.img || await actorImg(p.n); if (!u || castKeep.has(u)) continue;
      const im = new Image(); castKeep.set(u, im); if (castKeep.size > 240) castKeep.delete(castKeep.keys().next().value);
      await new Promise(r => { im.onload = r; im.onerror = () => { castKeep.delete(u); r() }; im.src = u });
      if (!p.img && go()) $$('#detc i[data-actor]:not(.ph-on)').forEach(el => { if (el.dataset.actor === p.n) loadActor(el) });
    }
  };
  for (let k = 0; k < 6; k++) next();
}
function fillActors(root){
  root.querySelectorAll('i[data-actor]:not(.ph-on)').forEach(el => actIO ? actIO.observe(el) : loadActor(el));
}
/* ---- Poster schon scharf, bevor das Fenster aufgeht ----
   Nur was gerade wirklich auf dem Schirm steht (kurz stehen geblieben), höchstens zwei auf einmal: Daten und großes Poster in den Zwischenspeicher.
   Beim Berühren wird es dann fertig entpackt. Es bleibt immer nur eines im Arbeitsspeicher (iPhone) */
let HOT = null;
function heat(it){
  const raw = it && heroRaw(it); if (!isHQ(raw)) return;
  const u = smallImg(raw, 'xl'); if (HOT?.u === u) return;
  const im = new Image(), h = HOT = {u, im, ok:false}; im.referrerPolicy = 'no-referrer'; im.src = u;
  h.p = im.decode().then(() => h.ok = true, () => { if (HOT === h) HOT = null });
}
const hotFor = it => HOT?.ok && it && HOT.u === smallImg(heroRaw(it), 'xl') ? HOT : null;
const wxDone = new Set(), wxQ = []; let wxN = 0;
function warmXL(it){ if (!it || wxDone.has(it.id) || navigator.connection?.saveData) return; wxDone.add(it.id); wxQ.push(it); wxRun() }
function wxRun(){
  while (wxN < 2 && wxQ.length){
    const it = wxQ.pop(); wxN++;                            // zuletzt Gesehenes zuerst
    (async () => {
      if (S.key) await detailsBase(it).catch(() => {});
      const raw = posterKnown(it); if (!isHQ(raw)) return;
      await new Promise(f => { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.onload = i.onerror = f; i.src = smallImg(heroRaw(it), 'xl') });
      // die Daten nennen ein anderes Plakat → Kachel umstellen, sobald sie gerade keiner sieht (swapTile)
      const s = smallImg(raw, false), l = $$('#list .gi').filter(x => x.dataset.id === it.id).map(x => x.querySelector('img')).filter(x => x && x.src !== s);
      if (l.length){ const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = s; await i.decode().then(() => l.forEach(x => swapTile(x, s)), () => {}) }
    })().catch(() => {}).finally(() => { wxN--; wxRun() });
  }
}
const wxT = new Map(), wxIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(({target:t, isIntersecting:on}) => {
  clearTimeout(wxT.get(t)); wxT.delete(t);
  if (on) wxT.set(t, setTimeout(() => { wxT.delete(t); wxIO.unobserve(t); if (t.isConnected) warmXL(item(t.dataset.id)) }, 250));
})) : null;
document.addEventListener('pointerdown', e => { const t = e.target.closest?.('.gi[data-id],.res[data-id],.fav[data-id],.dri[data-open],.fyc[data-id]'); if (t) heat(item(t.dataset.id || t.dataset.open)) }, true);
/* Wie bei TikTok: Das Poster wächst aus seiner Kachel, bis es genau dort liegt, wo es auf der Seite steht. Währenddessen blenden
   der dunkle Verlauf, Titel, Knöpfe und Beschreibung an ihrem Platz ein. Beim Schließen dasselbe rückwärts.
   Poster und Verlauf liegen dabei als Attrappe HINTER der Seite – am Ende wird unsichtbar auf die echte Seite gewechselt. */
let zoomA = null;
function zoomDetail(el, open, dy = 0, drag = null){
  if (!el?.isConnected) return null;
  const det = $('#det'), box = $('#det .dbox'), hero = box.querySelector('.dhero');
  const a = det.getBoundingClientRect(), r = el.getBoundingClientRect();
  if (!hero || !r.width || !a.width || r.bottom < a.top || r.top > a.bottom) return null;
  zoomA?.stop();
  // Attrappe = das ganze Poster in seinem echten Seitenverhältnis, Endgröße so, wie object-fit:cover es oben auf der Seite zeigt (Ausschnitt 18 % von oben)
  const ti = el.matches('img') ? el : el.querySelector('img'), hot = open && hotFor(detIt), bi = hot?.im || ti, ar = bi?.naturalWidth ? bi.naturalWidth / bi.naturalHeight : r.width / r.height;
  const W = hero.clientWidth, H = hero.clientHeight, w = Math.max(W, H * ar), h = w / ar;
  const ox = (W - w) / 2, oy = (H - h) * .18, pic = ti || el, rad = parseFloat(getComputedStyle(pic).borderRadius) || parseFloat(getComputedStyle(el).borderRadius) || 0;
  // in der Kachel: Poster füllt sie mittig, der Rest ist abgeschnitten
  const tw = Math.max(r.width, r.height * ar), th = tw / ar, k = w / tw, cx = (tw - r.width) / 2, cy = (th - r.height) / 2;
  const g = document.createElement('div'); g.className = 'dghost'; g.style.width = w + 'px'; g.style.height = h + 'px';
  const hi = hero.querySelector('.dhimg img'), src = (!open && hi?.complete && hi.naturalWidth && hi.src) || (!heroAlt && hot?.u) || ti?.currentSrc || ti?.src || hot?.u;
  if (src) g.style.backgroundImage = `url("${src}")`;
  else { const c = el.firstElementChild?.cloneNode(true); if (c) g.append(c) }
  // beim Schließen blendet es unterwegs zurück auf das Plakat aus der Liste
  if (!open && ti?.naturalWidth && src !== ti.src){ const n = new Image(); n.className = 'dsharp'; n.alt = ''; n.referrerPolicy = 'no-referrer'; n.src = ti.currentSrc || ti.src; g.append(n); n.animate([{opacity:0}, {opacity:1}], {duration:220, fill:'both'}) }
  const fd = document.createElement('div'); fd.className = 'dfade'; fd.innerHTML = '<i></i><b></b>'; fd.style.setProperty('--hh', H + 'px');
  const [top, sheet] = fd.children, off = open ? 0 : dy - Math.min(box.scrollTop, H * .5);
  det.prepend(g, fd);
  const small = {transform:`translate(${r.left - a.left - cx}px,${r.top - a.top - cy}px) scale(${1 / k})`, clipPath:`inset(${cy * k}px ${cx * k}px ${cy * k}px ${cx * k}px round ${rad * k}px)`};
  let big = {transform:`translate(${ox}px,${oy + off}px) scale(1)`, clipPath:`inset(0px ${-ox}px 0px ${-ox}px round 0px)`}, from = 1;
  if (drag){                                             // weggewischt: genau da weitermachen, wo der Finger die Seite losgelassen hat
    const {x, s, rad:R, dim} = drag, tx = x + a.width * (1 - s) / 2, ty = a.height * (1 - s) / 2;
    big = {transform:`translate(${tx + ox * s}px,${ty + (oy + off) * s}px) scale(${s})`, clipPath:`inset(${Math.max(0, -oy - off)}px ${-ox}px 0px ${-ox}px round ${R}px)`};
    fd.style.cssText += `;transform-origin:0 0;transform:translate(${tx}px,${ty}px) scale(${s});border-radius:${R}px`; from = dim;
  }
  const T = open ? 340 : 320, ease = open ? 'cubic-bezier(.25,.8,.25,1)' : 'cubic-bezier(.4,.05,.2,1)', dim = c => ({backgroundColor:`rgba(15,13,14,${c})`});
  det.classList.add('zoom'); det.classList.toggle('zin', open); det.classList.toggle('zout', !open);
  el.style.visibility = 'hidden';
  const an = [g.animate(open ? [small, big] : [big, small], {duration:T, easing:ease, fill:'both'}),
    det.animate(open ? [dim(0), dim(1)] : [dim(from), dim(0)], {duration:T, easing:'ease-out', fill:'both'}),
    sheet.animate(open ? [{opacity:0}, {opacity:1}] : [{transform:`translateY(${off}px)`, opacity:1}, {transform:`translateY(${off}px)`, opacity:0}], {duration:open ? 260 : 200, delay:open ? 60 : 0, easing:'ease-out', fill:'both'}),
    top.animate(open ? [{opacity:0}, {opacity:1}] : [{opacity:1}, {opacity:0}], {duration:open ? 300 : 200, fill:'both'})];
  // Inhalt blendet an seinem Platz ein, nichts fährt von unten rein
  if (open){
    const parts = [...box.querySelectorAll('.dkick,#dett,.dst'), box.querySelector('.dmid')].filter(Boolean);
    parts.forEach(x => an.push(x.animate([{opacity:0}, {opacity:1}], {duration:220, delay:110, easing:'ease-out', fill:'backwards'})));
    const x = box.querySelector('.dx'); if (x) an.push(x.animate([{opacity:0}, {opacity:1}], {duration:220, delay:110, fill:'backwards'}));
  }
  // schon beim Öffnen gescrollt → Poster und Verlauf gehen mit, sonst springen sie am Ende nach oben
  const follow = () => { g.style.translate = fd.style.translate = `0 ${-box.scrollTop}px` };
  if (open) box.addEventListener('scroll', follow, {passive:true});
  const me = zoomA = {stop(){ if (zoomA !== me) return; zoomA = null; box.removeEventListener('scroll', follow); an.forEach(x => x.cancel()); g.remove(); fd.remove(); el.style.visibility = ''; det.classList.remove('zin', 'zout') }};
  const wait = ms => new Promise(f => setTimeout(f, ms));
  // Zeitgeber als Netz: Im Hintergrund-Tab laufen Animationen nicht zu Ende
  if (!open) return Promise.race([an[0].finished.catch(() => {}), wait(T + 150)]).then(() => me);
  return (async () => {
    // scharfes Bild über die Attrappe legen, sobald es da ist – meist noch während sie wächst; gleicher Ausschnitt, also kein Sprung
    const im = hero.querySelector('.dhimg img'); let fade; if (im) im.decode().then(async () => {
      if (zoomA !== me || !im.naturalWidth) return;
      const n = new Image(); n.className = 'dsharp'; n.alt = ''; n.referrerPolicy = 'no-referrer'; n.src = im.currentSrc || im.src;
      await n.decode(); if (zoomA !== me) return;
      // genau dorthin legen, wo es gleich auf der Seite liegt – auch wenn es ein anderes Seitenverhältnis hat als die Kachel
      const r2 = n.naturalWidth / n.naturalHeight, w2 = Math.max(W, H * r2), h2 = w2 / r2;
      n.style.cssText = `inset:auto;left:${(W - w2) / 2 - ox}px;top:${(H - h2) * .18 - oy}px;width:${w2}px;height:${h2}px`;
      g.append(n); n.animate([{opacity:0}, {opacity:1}], {duration:200, easing:'ease-out', fill:'both'}); fade = wait(210);
    }).catch(() => {});
    await wait(T + 10); await fade;      // danach übernimmt sofort die echte Seite; ist das scharfe Bild noch nicht da, liegt dort die kleine Fassung (.pre)
    if (zoomA !== me) return;
    me.stop();
  })();
}
/* Das Film-Fenster ist ein eigener Schritt im Verlauf des Browsers: Die Zurück-Geste vom iPhone (und die Zurück-Taste bei Android) schließt damit nur den Film,
   man bleibt in der Liste. Zu geht es auch anders (X, Wischen), dann wird der Schritt kurz danach wieder weggeräumt. */
let detBack = false;
if (window.history.state?.det) window.history.replaceState(null, '');
function detPush(){ if (!window.history.state?.det) window.history.pushState({det:1}, '') }
function detPop(){ setTimeout(() => { if (!detIt && window.history.state?.det){ detBack = true; window.history.back() } }, 420) }
window.addEventListener('popstate', e => {
  if (detBack){ detBack = false; if (detIt) detPush(); return }          // selbst weggeräumt; inzwischen schon der nächste Film offen → neuer Schritt
  if (!detIt || e.state?.det) return;
  if (CFM) closeConfirm(false);
  const own = e.hasUAVisualTransition; closeDetail(0, null, own); if (own) $('#det').hidden = true;      // das iPhone hat die Seite schon selbst weggeschoben
});
function closeDetail(dy = 0, drag = null, fade){      // fade = nur ausblenden, das Poster fliegt selbst weiter (flySeen)
  if (!detIt) return;
  opTok++; const d = $('#det'), id = detIt.id, pop = d.classList.contains('pop'); let el = detFrom;
  detIt = null; detRate = null; detPop();
  if (pop || !el) TV?.b.replaceChildren(), TV = null; else trailerOff();      // Ton sofort aus; beim Zurückfliegen in die Kachel steht oben wieder das Poster
  if (GAL){ galGo(GAL, 0, false); GAL = null }
  // Liste inzwischen neu gezeichnet? Dann in die neue Kachel desselben Films zurück
  if (el && !el.isConnected) el = cur === 'fuerdich' ? fyPic(id) : $$('#list .gi').find(x => x.dataset.id === id);
  if (fade) el = null;
  const back = !pop && el && zoomDetail(el, false, +dy || 0, drag);
  const done = () => { $('#det .dbox').scrollTop = 0; d.hidden = true; d.classList.remove('on', 'closing', 'pop', 'zoom', 'zin', 'zout'); dragReset() };
  if (back) return back.then(me => { if (!detIt) done(); me.stop() });
  zoomA?.stop(); d.classList.remove('zoom');
  if (drag) d.style.setProperty('--cx', drag.x + 'px'); else if (dy) d.style.setProperty('--cy', dy + 60 + 'px');      // von da, wo der Finger losgelassen hat, weiter nach unten
  d.classList.add('closing');
  d.classList.remove('on');
  setTimeout(() => { if (!detIt) done() }, 360);
}
$('#det').addEventListener('click', e => { if (e.target.id === 'det') closeDetail() });
/* Wegziehen zum Schließen (wie iOS): nach unten oder – mit dem Finger – von links nach rechts.
   Beim Wischen nach rechts hängt die Seite am Finger und fliegt beim Loslassen in ihre Kachel zurück (Öffnen rückwärts). */
function dragReset(){
  const d = $('#det'), b = $('#det .dbox');
  for (const p of ['transform', 'transition', 'border-radius']) b.style.removeProperty(p);
  d.style.removeProperty('background'); d.style.removeProperty('--cx'); d.style.removeProperty('--cy');
}
{
  const det = $('#det'), box = $('#det .dbox'); let g = null, noClick = false;
  const edge = x => x - box.getBoundingClientRect().left <= 24;
  const pose = x => { const p = Math.min(1, x / box.clientWidth); return {x, s:1 - .12 * p, rad:Math.min(28, x * .35), dim:.75 * (1 - .7 * p)} };
  // iPhone: am linken Rand würde sonst Safaris eigene Zurück-Geste die Seite dahinter wechseln
  if ('GestureEvent' in window) box.addEventListener('touchstart', e => { if (e.touches.length === 1 && edge(e.touches[0].clientX)) e.preventDefault() }, {passive:false});
  box.addEventListener('pointerdown', e => {
    if (e.button > 0 || !e.isPrimary || !detIt || CFM) return;
    const side = e.pointerType !== 'mouse' && (edge(e.clientX) || !(e.target.closest('.dcast,.drow,.phrow') || (GAL?.i > 0 && e.target.closest('.dhero'))));        // Besetzung und Reihe lassen sich selbst seitlich schieben
    const down = e.pointerType === 'mouse' && box.scrollTop <= 0 && !e.target.closest('button,a');      // mit dem Finger: siehe unten
    g = side || down ? {id:e.pointerId, x0:e.clientX, y0:e.clientY, t0:e.timeStamp, side, down, on:'', v:0} : null;
  });
  box.addEventListener('pointermove', e => {
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.on){
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (g.side && dx > Math.abs(dy) * 1.2) g.on = 'x'; else if (g.down && dy > Math.abs(dx)) g.on = 'y'; else { g = null; return }
      if (g.on === 'x'){ zoomA?.stop(); try{ box.setPointerCapture(g.id) }catch{} }
      box.style.transition = 'none';
    }
    if (g.on === 'y'){ g.v = Math.max(0, dy); box.style.transform = `translateY(${g.v}px)`; return }
    g.v = Math.max(0, dx - 8); const p = g.pose = pose(g.v);
    box.style.transform = `translateX(${p.x}px) scale(${p.s})`;
    if (!det.classList.contains('pop')){ box.style.borderRadius = p.rad + 'px'; det.style.background = `rgba(15,13,14,${p.dim})` }
  });
  const up = e => {
    if (!g || g.id !== e.pointerId) return;
    const {on, v, t0, pose:p} = g; g = null; if (!on) return;
    if (on === 'y'){ if (v > 110) closeDetail(v); else dragReset(); return }
    noClick = true; setTimeout(() => noClick = false, 80);
    if (e.type === 'pointerup' && p && (v > box.clientWidth * .28 || (v > 40 && v / Math.max(1, e.timeStamp - t0) > .5))) return closeDetail(0, p);
    const t = box.style.transform; dragReset();
    if (t) box.animate([{transform:t}, {transform:'none'}], {duration:240, easing:'cubic-bezier(.2,.85,.25,1)'});
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('click', e => { if (noClick){ e.stopPropagation(); e.preventDefault() } }, true);
}
/* Mit dem Finger nach unten: ganz oben ziehen schließt den Film. Auch wenn man von weiter unten hochscrollt und oben einfach weiterzieht.
   Mit Widerstand: Die Seite folgt dem Finger immer zäher. Hochscrollen mit Schwung allein schließt nie, da muss man oben noch ein gutes Stück weiterziehen.
   Eigene Touch-Ereignisse, weil der Browser die anderen abbricht, sobald er selbst scrollt */
const PULL = {top:150, scroll:260, free:30}, pullY = v => 260 * (1 - 1 / (v * .5 / 260 + 1));      // so weit muss der Finger: direkt von oben / nach dem Hochscrollen (die ersten Pixel zählen da nicht)
{
  const box = $('#det .dbox'); let T = null;
  const back = () => { const t = box.style.transform; dragReset(); if (t) box.animate([{transform:t}, {transform:'none'}], {duration:240, easing:'cubic-bezier(.2,.85,.25,1)'}) };
  box.addEventListener('touchstart', e => {
    if (T?.on) back(); T = null;
    if (e.touches.length !== 1 || !detIt || CFM) return;
    const p = e.touches[0], top = box.scrollTop <= 0; T = {x:p.clientX, y:p.clientY, base:top ? p.clientY : null, top, on:false, v:0, h:[]};
  }, {passive:true});
  box.addEventListener('touchmove', e => {
    if (!T) return; if (e.touches.length !== 1 || !detIt){ if (T.on) back(); T = null; return }
    const p = e.touches[0], dx = Math.abs(p.clientX - T.x), dy = p.clientY - T.y;
    if (!T.on){
      if (!T.dir && Math.max(dx, Math.abs(dy)) > 6){ if (dx > Math.abs(dy)) return T = null; T.dir = 1 }      // seitlich: Zurückwischen oder Besetzung schieben
      if (box.scrollTop > 0){ T.base = null; T.top = false; return }
      if (T.base === null || p.clientY < T.base) T.base = p.clientY;
      const d = p.clientY - T.base; if (d <= 0) return;
      if (e.cancelable) e.preventDefault();
      if (d < (T.top ? 8 : PULL.free) || !T.dir) return;
      T.on = true; T.base = p.clientY; zoomA?.stop(); box.getAnimations().forEach(x => x.cancel()); box.style.transition = 'none';
    }
    if (e.cancelable) e.preventDefault();
    T.v = Math.max(0, p.clientY - T.base); T.h.push([e.timeStamp, T.v]); while (T.h.length > 2 && e.timeStamp - T.h[0][0] > 100) T.h.shift();
    box.style.transform = `translateY(${pullY(T.v).toFixed(1)}px)`;
    const ok = T.v > (T.top ? PULL.top : PULL.scroll); if (ok !== T.ok){ T.ok = ok; if (ok) buzz() }      // ab hier schließt es beim Loslassen
  }, {passive:false});
  const end = e => {
    const t = T; T = null; if (!t?.on) return;
    const [a, b] = [t.h[0], t.h.at(-1)], v = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
    if (e.type === 'touchend' && detIt && (t.ok || (t.top && t.v > 90 && v > 1.1))) closeDetail(pullY(t.v)); else back();      // nicht erst zurücksetzen, sonst blitzt der Film für ein Bild an seinem alten Platz auf
  };
  box.addEventListener('touchend', end); box.addEventListener('touchcancel', end);
}
/* Am PC: Besetzung und Reihe mit gedrückter Maus ziehen (mit dem Finger geht das von selbst) */
{
  const c = $('#detc'); let m = null, eat = false;
  c.addEventListener('pointerdown', e => { eat = false; const r = e.pointerType === 'mouse' && e.button === 0 && !e.target.closest('.cnext') && e.target.closest('.dcast,.drow'); m = r ? {r, x:e.clientX, l:r.scrollLeft} : null });
  addEventListener('pointermove', e => { if (!m) return; if (!(e.buttons & 1)) return m = null; const d = e.clientX - m.x; if (Math.abs(d) > 5) eat = true; if (eat) m.r.scrollLeft = m.l - d });
  addEventListener('pointerup', () => { m = null; if (eat) setTimeout(() => eat = false, 80) });      // nur den Klick direkt nach dem Ziehen schlucken
  c.addEventListener('dragstart', e => { if (e.target.closest?.('.dcast,.drow')) e.preventDefault() });
  c.addEventListener('click', e => { if (eat){ eat = false; e.stopPropagation(); e.preventDefault() } }, true);
}
/* Schon beim Berühren das große Poster laden – bis das Fenster offen ist, ist es meistens da */
document.addEventListener('pointerdown', e => {
  const x = e.target.closest?.('.gi[data-id],.res,.fav,.dri,.fyc'); if (!x) return;
  const it = x.dataset.i !== undefined && x.classList.contains('fyc') ? recs[x.dataset.i]?.it : item(x.dataset.id || x.dataset.open);
  if (it && posterKnown(it)) warmPosters([it], 'xl');
}, {passive:true, capture:true});
function openSheet(html){ restoreSet(); $('#sheetc').innerHTML = html; fillPosters($('#sheetc')); $('#sheet').classList.add('on'); $('#scrim').classList.add('on'); $('#sheet').scrollTop = 0 }
function closeSheet(){ $('#sheet').classList.remove('on'); $('#scrim').classList.remove('on'); setTimeout(() => { if (!$('#sheet').classList.contains('on')) restoreSet() }, 260) }
$('#scrim').onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape'){ closeSheet(); if (detIt) closeDetail() } });

/* ---------- Profil ---------- */
let listTab = 'all', profTab = 'recent';                    // 'list' = Seite „Sammlung“
const PTABS = ['recent', 'loved', 'likes'];
/* Umgekippte Popcorn-Tüte mit ein paar Popcorn daneben */
const POPCORN = `<svg class="popc" viewBox="0 0 220 120" aria-hidden="true">
  <ellipse cx="110" cy="108" rx="92" ry="7" fill="#000" opacity=".35"/>
  <g transform="translate(42 98) rotate(76)">
    <path d="M-30 0 L30 0 L40 -78 L-40 -78 Z" fill="#f3ede4"/>
    <path d="M-30 0 L-18 0 L-24 -78 L-40 -78 Z M-6 0 L6 0 L8 -78 L-8 -78 Z M18 0 L30 0 L40 -78 L24 -78 Z" fill="#e5483b"/>
    <path d="M-40 -78 L40 -78 L39 -70 L-39 -70 Z" fill="#c9372c"/>
  </g>
  <g fill="#fff6dc" stroke="#e9c66c" stroke-width="1.6">
    <path d="M150 86c-6-7 2-15 8-11 3-7 14-5 13 3 7 1 7 11 0 12-2 7-12 7-14 1-5 3-11-1-7-5z"/>
    <path d="M178 99c-4-5 2-10 6-7 3-5 10-3 9 2 5 1 4 8-1 8-2 5-9 4-10 0-3 2-7-1-4-3z"/>
    <path d="M128 100c-4-4 1-9 5-6 2-4 9-3 8 2 4 1 4 7-1 7-1 4-7 4-8 0-3 2-6-1-4-3z"/>
    <path d="M196 80c-3-4 1-7 4-5 2-3 7-2 6 2 3 1 3 5-1 5-1 3-5 3-6 0-2 1-4-1-3-2z"/>
    <path d="M160 105c-2-3 1-5 3-4 1-2 5-1 4 1 2 0 2 3 0 3 0 2-3 2-4 0-1 1-3 0-3 0z"/>
  </g>
</svg>`;
const likedIds = () => Object.entries(S.likes || {}).filter(([, t]) => t > 0).sort((a,b) => b[1] - a[1]).map(([id]) => item(id)).filter(Boolean);
let profSig = ''; const profNow = () => rateSig() + '|' + JSON.stringify(S.profile).length;
function renderProfile(){
  profSig = profNow(); $('.pbody').style.minHeight = '';
  const p = S.profile;
  $('#pname').value = p.name || '';
  $('#avinit').textContent = (p.name || '?').trim().charAt(0).toUpperCase() || '?';
  $('#avwrap').classList.toggle('has', !!p.avatar); $('#avwrap').setAttribute('aria-label', p.avatar ? 'Profilbild ansehen' : 'Profilbild hinzufügen');
  if (p.avatar) $('#avimg').src = p.avatar;
  const R = Object.entries(S.r);
  const c = s => R.filter(([,r]) => r.s === s).length;
  const w = R.filter(([,r]) => r.s==='seen'||r.s==='loved').map(([id]) => item(id)).filter(Boolean);
  const wAll = R.filter(([,r]) => WATCH(r.s)).map(([id]) => item(id)).filter(Boolean);
  const tv = wAll.filter(i => i.k === 'tv').length, mv = wAll.length - tv, lv = c('loved');
  $('#stats').innerHTML = [[mv, mv === 1 ? 'Film' : 'Filme', 'movie'], [tv, tv === 1 ? 'Serie' : 'Serien', 'tv'], [lv, pkn(5), 'loved']].map(([n,l,g]) => `<div data-go="${g}" role="button"><b>${n}</b>${l}</div>`).join('');
  renderSubs(); renderFavs(); renderGenres();
  renderMosaic(w);
  renderList();
  $('#tmdbkey').value = S.key ? '••••••••' + S.key.slice(-4) : '';
}
/* ---- Zuletzt geschaut: erster Reiter im Profil, neueste zuerst. Alles, was man je geschaut hat, liegt auf einer eigenen Seite (#gesehen) ---- */
const recentIds = () => Object.entries(S.r).filter(([id, r]) => r.w > 0 && WATCH(r.s) && item(id)).sort((a, b) => b[1].w - a[1].w).slice(0, 30).map(([id]) => id);
function agoDay(t){
  const d = new Date(t), now = new Date(), day = x => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5, n = day(now) - day(d);
  return n < 1 ? 'Heute' : n < 2 ? 'Gestern' : n < 7 ? `Vor ${n} Tagen` : d.toLocaleDateString('de-DE', {day:'numeric', month:'short', ...(d.getFullYear() !== now.getFullYear() && {year:'2-digit'})});
}
/* ---- Kalender wie auf dem iPhone ----
   „Gestern“ antippen: Monatsblatt mit runden Tagen. Oben auf den Monat tippen: Räder für Monat und Jahr. Tag antippen = übernommen */
document.querySelector('#app').insertAdjacentHTML('beforeend', '<div id="cal" class="cal" hidden><div class="calb" role="dialog" aria-modal="true" aria-label="Datum ändern"></div></div>');
const MONTHS = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'], CAL_Y0 = 1950;
let CAL = null, calT = 0;                                   // {y, m = gezeigter Monat, sel = gewählter Tag, ok(Zeit), wheel, btn}
const dayNo = (y, m, d) => y * 1e4 + m * 100 + d, dayOf = t => { const d = new Date(t); return dayNo(d.getFullYear(), d.getMonth(), d.getDate()) };
function calDraw(dir){
  const c = CAL, b = $('#cal .calb'), now = new Date(), ny = now.getFullYear(), nm = now.getMonth(), today = dayOf(now), last = c.y === ny && c.m === nm, first = c.y === CAL_Y0 && !c.m;
  const chev = p => `<svg viewBox="0 0 24 24"><path d="${p}"/></svg>`;
  let main;
  if (c.wheel) main = `<div class="calw"><div data-wh="m" tabindex="0" aria-label="Monat">${MONTHS.map(x => `<span>${x}</span>`).join('')}</div><div data-wh="y" tabindex="0" aria-label="Jahr">${Array.from({length:ny - CAL_Y0 + 1}, (_, k) => `<span>${CAL_Y0 + k}</span>`).join('')}</div></div>`;
  else {
    const pad = (new Date(c.y, c.m, 1).getDay() + 6) % 7, n = new Date(c.y, c.m + 1, 0).getDate();
    main = `<div class="calwd" aria-hidden="true">${['MO','DI','MI','DO','FR','SA','SO'].map(x => `<span>${x}</span>`).join('')}</div><div class="cald">${'<i></i>'.repeat(pad)}${Array.from({length:n}, (_, k) => { const v = dayNo(c.y, c.m, k + 1);
      return `<button data-d="${k + 1}" class="${v === c.sel ? 'on' : ''}${v === today ? ' now' : ''}"${v > today ? ' disabled' : ''}${v === c.sel ? ' aria-current="date"' : ''} aria-label="${k + 1}. ${MONTHS[c.m]} ${c.y}"><span>${k + 1}</span></button>` }).join('')}</div>`;
  }
  b.innerHTML = `<div class="calh"><button data-cal="t" class="${c.wheel ? 'on' : ''}" aria-expanded="${!!c.wheel}">${MONTHS[c.m]} ${c.y}${chev('m9 5 7 7-7 7')}</button><button data-cal="-1" aria-label="Voriger Monat"${c.wheel || first ? ' disabled' : ''}>${chev('m15 5-7 7 7 7')}</button><button data-cal="1" aria-label="Nächster Monat"${c.wheel || last ? ' disabled' : ''}>${chev('m9 5 7 7-7 7')}</button></div><div class="calm">${main}</div><button data-cal="none" class="caln${c.sel ? '' : ' on'}">Ohne Datum</button>`;
  if (dir) b.querySelector('.cald').animate([{transform:`translateX(${dir * 36}px)`, opacity:0}, {transform:'none', opacity:1}], {duration:240, easing:'cubic-bezier(.2,.85,.25,1)'});
  if (c.wheel) b.querySelectorAll('[data-wh]').forEach(w => {
    const mon = w.dataset.wh === 'm', mark = k => [...w.children].forEach((x, n) => x.classList.toggle('on', n === k)), at = mon ? c.m : c.y - CAL_Y0;
    w.scrollTop = at * 36; mark(at);
    w.onclick = e => { const k = [...w.children].indexOf(e.target); if (k >= 0) w.scrollTo({top:k * 36, behavior:'smooth'}) };
    w.onscroll = () => {
      if (CAL !== c || !c.wheel) return;
      const k = Math.max(0, Math.min(w.children.length - 1, Math.round(w.scrollTop / 36))); mark(k);
      if (mon) c.m = k; else c.y = CAL_Y0 + k;
      const over = c.y === ny && c.m > nm;                   // Zukunft gibt es nicht → Monatsrad rollt zurück
      b.querySelector('[data-cal=t]').firstChild.data = MONTHS[over ? nm : c.m] + ' ' + c.y;
      clearTimeout(c.t); c.t = setTimeout(() => { if (CAL === c && c.wheel && c.y === ny && c.m > nm){ c.m = nm; b.querySelector('[data-wh=m]').scrollTo({top:nm * 36, behavior:'smooth'}) } }, 160);
    };
  });
}
function openCal(btn, t, ok){
  const d = new Date(t || Date.now()), m = $('#cal'), b = m.firstElementChild, a = $('#app').getBoundingClientRect(), r = btn.getBoundingClientRect();
  CAL = {y:Math.max(CAL_Y0, d.getFullYear()), m:d.getMonth(), sel:t ? dayOf(t) : 0, ok, btn}; clearTimeout(calT);
  m.hidden = false; m.classList.remove('on'); calDraw();
  const w = b.offsetWidth, h = b.offsetHeight, mid = r.left + r.width / 2 - a.left, x = Math.max(12, Math.min(a.width - w - 12, mid - w / 2)), up = r.top - a.top - h - 8;
  const y = up >= 12 ? up : Math.min(r.bottom - a.top + 8, a.height - h - 12);
  b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.transformOrigin = `${mid - x}px ${up >= 12 ? '100%' : '0'}`;
  void b.offsetWidth; m.classList.add('on');
}
function closeCal(){ if (!CAL) return; clearTimeout(CAL.t); CAL = null; const m = $('#cal'); m.classList.remove('on'); calT = setTimeout(() => { m.hidden = true }, 220) }
$('#cal').addEventListener('click', e => {
  if (!CAL) return; if (e.target.id === 'cal') return closeCal();
  const b = e.target.closest('button'); if (!b || b.disabled) return; const c = CAL;
  if (b.dataset.cal === 'none'){ closeCal(); if (c.sel) c.ok(null); return }      // geschaut, aber keine Ahnung wann
  if (b.dataset.cal === 't'){ const now = new Date(); if (c.y === now.getFullYear()) c.m = Math.min(c.m, now.getMonth()); c.wheel = !c.wheel; return calDraw() }
  if (b.dataset.cal){ const n = +b.dataset.cal, d = new Date(c.y, c.m + n, 1); c.y = d.getFullYear(); c.m = d.getMonth(); return calDraw(n) }
  if (b.dataset.d){
    const d = +b.dataset.d, v = dayNo(c.y, c.m, d), t = v === dayOf(Date.now()) ? Date.now() : new Date(c.y, c.m, d, 12).getTime();
    $('#cal .cald .on')?.classList.remove('on'); b.classList.add('on');
    setTimeout(() => { if (CAL !== c) return; closeCal(); if (v !== c.sel) c.ok(t) }, 160);      // kurz zeigen, was gewählt wurde
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && CAL){ e.stopImmediatePropagation(); const b = CAL.btn; closeCal(); b.focus?.() } }, true);
/* Unauffällig: „Gestern“ unter dem Film ist ein kleiner Knopf */
$('#list').addEventListener('click', e => {
  const b = e.target.closest('[data-w]'), id = b?.dataset.w, r = S.r[id]; if (!r) return;
  openCal(b, r.w, t => { const x = S.r[id]; if (!x) return; if (!t){ markSeen(item(id), false); return toast('Liegt weiter in deiner Sammlung') } x.w = t; x.at = (x.at || 0) + 1; save(); if (cur === 'profil') renderList() });      // at + 1, damit andere Geräte es übernehmen
});
let landing = '';                                          // dieser Titel ist noch im Anflug, sein Platz bleibt so lange leer
function recentHTML(){
  const l = recentIds(), all = listIds('all', '');
  return (l.length ? l.map(id => { const it = item(id), s = st(id); return `<div class="rci${id === landing ? ' wait' : ''}"><div class="gi" data-id="${esc(id)}">${posterSlot(it, 'gimg')}<i class="gs s-${s}">${RB(s)}</i></div><button class="rcd" data-w="${esc(id)}" aria-haspopup="dialog" aria-label="${agoDay(S.r[id].w)}, Datum ändern"><small>${agoDay(S.r[id].w)}</small><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button></div>` }).join('')
    : `<div class="pempty">${POPCORN}<b>Noch nichts zuletzt geschaut.</b><small>Bewerte einen Film von deiner Watchlist, dann landet er hier</small></div>`)
    + (all.length ? '' : `<button class="allgo" data-rate-more><span><b>Filme bewerten</b><small>Trag ein, was du schon alles gesehen hast</small></span><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>`);
}
/* Schwebender Knopf über der Leiste, nur im Profil: führt zur ganzen Sammlung */
function renderAllGo(){
  $('#addseen').hidden = allMode || profTab !== 'recent'; $('#addseen').classList.toggle('solo', !listIds('all', '').length);
  const b = $('#allgo'), all = listIds('all', ''); b.hidden = !all.length || allMode; if (b.hidden) return;
  const key = all.length + all.slice(0, 3).map(i => i.id).join(); if (b.dataset.k === key) return; b.dataset.k = key;
  b.querySelector('.allp').innerHTML = all.slice(0, 3).map(it => `<i>${posterSlot(it, 'gimg')}</i>`).join(''); b.querySelector('small').textContent = all.length; fillPosters(b);
}
$('#allgo').onclick = () => goAll();
/* Seite „Sammlung“: dieselbe Liste mit Suche, Filter und Sortieren, nur ohne Profil-Kopf und Reiter */
let allMode = false, allK = '', tabWas = 'recent', topWas = 0;
const goAll = k => { allK = k || ''; location.hash = '#gesehen' };
const allBack = () => location.replace('#profil');
function setAll(on){                                       // stellt nur um, gezeichnet wird danach in route()
  if (on === allMode) return null; allMode = on; if (on) topWas = PROF.scrollTop;      // vor dem Umbau merken, danach ist die Seite kürzer
  PROF.classList.toggle('all', on);
  if (on){ tabWas = profTab; profTab = 'list' } else profTab = tabWas;
  listReset(); listTools(false); if (on) listK = allK;
  return () => { PROF.scrollTop = on ? 0 : topWas; PROF.animate([{transform:`translateX(${on ? 60 : -40}px)`, opacity:0}, {transform:'none', opacity:1}], {duration:300, easing:'cubic-bezier(.2,.85,.25,1)'}) };
}
$('#allback').onclick = allBack;
$('#stats').onclick = e => { const g = e.target.closest('[data-go]')?.dataset.go; if (g === 'loved') setProfTab('loved'); else if (g) goAll(g) };
function markSeen(it, on){                                 // von Hand rein oder raus; at + 1, damit andere Geräte es übernehmen
  const r = S.r[it.id]; if (!r) return; r.w = on ? Date.now() : 0; r.at = (r.at || 0) + 1; save();
  if (cur === 'profil') renderList();
}
/* Wo das ganze Poster gerade liegt (object-fit:cover zeigt nur einen Ausschnitt davon) – als 2:3-Karte */
function posterBox(wrap, it){
  const im = wrap?.querySelector('img'), el = im || wrap; if (!el) return null;
  const r = el.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const w = Math.max(r.width, r.height / 1.5), h = w * 1.5, y = wrap.classList.contains('dhimg') ? .18 : .5;
  return {src:(im?.naturalWidth && (im.currentSrc || im.src)) || '', x:r.left + r.width / 2, y:r.top + (r.height - h) * y + h / 2, w};
}
/* Bahn für alles, was ganz (nicht nur als Poster) ins Profil springt: zusammenziehen, kurz zeigen, im Bogen in den Profil-Knopf. r = wo es gerade liegt */
const HOME_T = 1200;
function homePath(r, kM){
  const app = $('#app').getBoundingClientRect(), g = $('#nav a[data-v="profil"] .ti').getBoundingClientRect(); if (!r.width || !g.width) return null;
  const s = {x:r.left + r.width / 2, y:r.top + r.height / 2}, m = {x:app.left + app.width / 2, y:app.top + app.height * .4}, e = {x:g.left + g.width / 2, y:g.top + g.height / 2}, c = {x:m.x + (e.x - m.x) * .35, y:m.y - 150};
  const kE = 24 / r.height, N = 54, K = [], mix = (p, q, u) => p + (q - p) * u;
  for (let i = 0; i <= N; i++){
    const p = i / N; let x, y, k, a;
    if (p < .36){ const u = p / .36 - 1, v = 1 + 2 * u ** 3 + u ** 2; x = mix(s.x, m.x, v); y = mix(s.y, m.y, v); k = mix(1, kM, v); a = -4 * v }      // zieht sich zusammen, schwingt leicht über
    else if (p < .5){ const u = Math.sin((p - .36) / .14 * Math.PI); x = m.x; y = m.y - 5 * u; k = kM * (1 + .03 * u); a = -4 }      // kurz zeigen
    else { const u = (p - .5) / .5, v = u < .5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2, o = 1 - v; x = o * o * m.x + 2 * o * v * c.x + v * v * e.x; y = o * o * m.y + 2 * o * v * c.y + v * v * e.y; k = kM * (kE / kM) ** v; a = -4 * o + 10 * Math.sin(v * Math.PI) * o }
    K.push({transform:`translate(${(x - s.x).toFixed(2)}px,${(y - s.y).toFixed(2)}px) rotate(${a.toFixed(2)}deg) scale(${k.toFixed(4)})`, opacity:p > .94 ? (1 - p) / .06 : 1});
  }
  return K;
}
const homeMark = (el, top) => { const i = document.createElement('i'); i.className = 'wmark'; i.innerHTML = FYI.like; i.style.top = top + 'px'; el.append(i);
  i.animate([{transform:'scale(0) rotate(-40deg)'}, {transform:'scale(1.25) rotate(8deg)', offset:.6}, {transform:'none'}], {duration:340, delay:HOME_T * .27, easing:'ease-out', fill:'both'}); return i };
const homeLand = () => { buzz(); popBurst($('#nav a[data-v="profil"]')) };
/* „Für dich“: Watchlist direkt am Film. Die ganze Karte fliegt ins Profil (Leiste unten, Filme/Serien und Filter bleiben stehen), der nächste Titel rückt von unten nach */
function flyCard(card, it){
  const box = $('#fy'), r = box.getBoundingClientRect(), K = !document.hidden && +card.dataset.i === fyIdx && !fyBusy && homePath(r, .44);
  if (!K) return;
  const A = $('#app').getBoundingClientRect(), lay = document.createElement('div'); lay.className = 'fy fly1';
  lay.style.cssText = `left:${r.left - A.left}px;top:${r.top - A.top}px;width:${r.width}px;height:${r.height}px`;
  $('#app').append(lay); lay.append(card); card.style.transform = 'none'; card.style.transition = 'none';      // die echte Karte, kein Abbild: nichts lädt neu
  homeMark(lay, r.height * .36);
  const an = lay.animate(K, {duration:HOME_T, fill:'both'});
  setTimeout(() => { lay.style.zIndex = 60 }, HOME_T * .34);      // erst hinter den Leisten, zum Landen davor
  fyNextSoon(it, 200);
  Promise.race([an.finished.catch(() => {}), new Promise(f => setTimeout(f, HOME_T + 250))]).then(() => { lay.remove(); homeLand() });
}
/* Gemerkt → weiter zum nächsten Titel (zählt nicht als weggewischt) */
function fyNextSoon(it, ms){
  setTimeout(() => { if (cur !== 'fuerdich' || recs[fyIdx]?.it.id !== it.id) return; fySk.has(it.id) || fySk.set(it.id, S.skip[it.id] || null); if (!fyGo(1)) renderFY(true) }, ms);
}
/* Auf die Watchlist aus dem schwebenden Fenster: Genau dieses Fenster wird klein, bekommt das Lesezeichen aufgedrückt und springt im Bogen in den Profil-Knopf */
let winGo = null;                                          // bricht einen laufenden Flug ab (z. B. weil schon der nächste Film geöffnet wird)
async function flyWindow(it, update){
  const d = $('#det'), b = $('#det .dbox'), r = b.getBoundingClientRect(), K = !document.hidden && homePath(r, .44);
  if (!K){ closeDetail(); return update() }
  if (GAL){ galGo(GAL, 0, false); GAL = null }
  if (TV){ const t = TV; TV = null; t.b.replaceChildren(); t.w.remove(); t.hero.classList.remove('play', 'show') }      // Trailer und Ton aus, oben steht wieder das Poster
  detIt = null; detRate = null; detPop();
  b.style.height = r.height + 'px';
  const mark = homeMark(b, b.scrollTop + r.height * .36);
  d.classList.add('wgo');
  const an = b.animate(K, {duration:HOME_T, fill:'both'});
  const stop = winGo = () => { if (winGo !== stop) return; winGo = null; b.scrollTop = 0; d.hidden = true; d.classList.remove('on', 'closing', 'pop', 'zoom', 'zin', 'zout', 'wgo'); b.style.removeProperty('height'); mark.remove(); an.cancel(); dragReset() };
  update(); if (cur === 'fuerdich') fyNextSoon(it, HOME_T * .5);
  await Promise.race([an.finished.catch(() => {}), new Promise(f => setTimeout(f, HOME_T + 250))]);
  if (winGo !== stop) return;
  stop(); homeLand();
}
/* Frisch bewertet: Das Poster löst sich aus dem Fenster, bekommt in der Mitte seine Bewertung aufgedrückt und fliegt klein im Bogen
   auf den ersten Platz bei „Zuletzt geschaut“ (im Profil) oder zum Profil-Knopf in der Leiste (von woanders aus). Nur Verschieben, Drehen, Skalieren – läuft in der Grafikkarte. */
async function flySeen(it, s, from, update){                 // s = Bewertung oder 'like' (Watchlist, aus der Suche)
  const prof = cur === 'profil' && !allMode, app = $('#app'), A = app.getBoundingClientRect(), L = $('#list');
  if (prof){ landing = it.id; if (profTab !== 'recent'){ profTab = 'recent'; listReset(); listTools(false) } }      // von der Watchlist rüber zu „Zuletzt geschaut“
  update?.();
  const land = () => { landing = ''; L.querySelector('.rci.wait')?.classList.remove('wait') };
  if (!from || document.hidden) return land();
  if (prof){                                               // das Fenster verdeckt die Seite noch: Reihe jetzt schon ins Bild holen
    const r = L.getBoundingClientRect(), th = L.querySelector('.rci')?.offsetHeight || 0, nav = $('#nav').getBoundingClientRect().top;
    if (r.top < A.top + 120 || r.top + th > nav) PROF.scrollTop = Math.max(0, PROF.scrollTop + r.top - A.top - (nav - A.top - th) * .7);
  }
  const goal = () => (prof ? L.querySelector('.rci.wait .gi') : $('#nav a[data-v="profil"] .ti'))?.getBoundingClientRect();
  const g = goal(); if (!g?.width) return land();
  const w = from.w, h = w * 1.5, kE = (prof ? g.width : 22) / w, kM = Math.min(A.width * .5, 230) / w, kB = prof ? kE : 84 / w, T = 1350;
  const card = document.createElement('div'); card.className = 'wfly';
  card.style.cssText = `width:${w}px;height:${h}px;border-radius:${10 / kB}px`;
  card.innerHTML = `${from.src ? `<img src="${esc(from.src)}" alt="" referrerpolicy="no-referrer">` : phHTML(it)}<i class="gs s-${s}" style="top:${5 / kB}px;right:${5 / kB}px">${RB(s)}</i>`;
  app.append(card);
  const a = {x:from.x - A.left, y:from.y - A.top}, m = {x:A.width / 2, y:A.height * .4}, e = {x:g.left + g.width / 2 - A.left, y:g.top + g.height / 2 - A.top}, c = {x:m.x + (e.x - m.x) * .3, y:Math.min(m.y, e.y) - 130};
  const mix = (p, q, u) => p + (q - p) * u, K = [], N = 54;
  for (let i = 0; i <= N; i++){
    const p = i / N; let x, y, k, r;
    if (p < .36){ const u = p / .36 - 1, v = 1 + 2.2 * u ** 3 + 1.2 * u ** 2; x = mix(a.x, m.x, v); y = mix(a.y, m.y, v); k = Math.max(kM * .9, mix(1, kM, v)); r = -4 * v }      // löst sich, schwingt leicht über
    else if (p < .54){ const u = (p - .36) / .18; x = m.x; y = m.y - 6 * Math.sin(u * Math.PI); k = kM * (1 + .035 * Math.sin(u * Math.PI)); r = -4 }                                  // kurz zeigen
    else { const u = (p - .54) / .46, v = u < .5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2, o = 1 - v; x = o * o * m.x + 2 * o * v * c.x + v * v * e.x; y = o * o * m.y + 2 * o * v * c.y + v * v * e.y; k = kM * (kE / kM) ** v; r = -4 * o + 9 * Math.sin(v * Math.PI) * o }
    K.push({transform:`translate(${(x - w / 2).toFixed(2)}px,${(y - h / 2).toFixed(2)}px) rotate(${r.toFixed(2)}deg) scale(${k.toFixed(4)})`, opacity:!prof && p > .92 ? (1 - p) / .08 : 1});
  }
  const an = card.animate(K, {duration:T, fill:'both'});
  card.firstElementChild.animate([{opacity:0}, {opacity:1}], {duration:140, fill:'backwards'});
  card.lastElementChild.animate([{transform:'scale(0) rotate(-40deg)'}, {transform:`scale(${1.35 / kB}) rotate(8deg)`, offset:.6}, {transform:`scale(${1 / kB})`}], {duration:360, delay:T * .33, easing:'ease-out', fill:'both'});
  const R = [...L.querySelectorAll('.rci')];
  if (prof) R.slice(1).forEach((x, i) => x.animate([{transform:`translate(${R[i].offsetLeft - x.offsetLeft}px,${R[i].offsetTop - x.offsetTop}px)`}, {transform:'none'}], {duration:440, delay:T * .56 + i * 22, easing:'cubic-bezier(.3,1.25,.5,1)', fill:'backwards'}));      // die anderen rücken auf und machen Platz
  await Promise.race([an.finished.catch(() => {}), new Promise(r => setTimeout(r, T + 250))]);
  buzz();
  if (prof){ const t = L.querySelector('.rci.wait .gi'); land(); if (t){ t.animate([{transform:'scale(1.16)'}, {transform:'scale(.95)', offset:.45}, {transform:'none'}], {duration:380, easing:'ease-out'}); popBurst(t.firstElementChild) } }
  else if (cur !== 'profil') popBurst($('#nav a[data-v="profil"]'));
  card.remove();
  await new Promise(r => setTimeout(r, 450));              // erst landen lassen, dann geht es weiter
}
const TABL = {all:'Alle', loved:'Richtig gut', seen:'Gut', gut3:'Gut', okay:'Okay', disliked:'Schlecht'};
/* Die Liste = alles, was man geschaut hat. Aufgeklappt lässt sie sich durchsuchen, filtern und sortieren. */
const tabCount = k => Object.entries(S.r).filter(([id, r]) => (k === 'all' ? WATCH(r.s) : ratingOf(r) === k) && item(id) && kindOk(item(id))).length;
/* Alle | Filme | Serien und Sortierung – gilt in Liste, „Richtig gut“ und Watchlist */
let listK = '', listSort = '';
const kindOk = it => !listK || (it.k === 'tv' ? 'tv' : 'movie') === listK;
const LSORT = {'':'Zuletzt hinzugefügt', new:'Neueste zuerst', old:'Älteste zuerst'};
const listIds = (tab, q) => Object.entries(S.r).filter(([,r]) => tab === 'later' ? r.s === 'later' : tab === 'all' ? WATCH(r.s) : ratingOf(r) === tab).sort((a,b) => (b[1].o || b[1].at) - (a[1].o || a[1].at)).map(([id]) => item(id)).filter(Boolean)
  .filter(it => !q || norm(it.t).includes(q) || norm(it.o).includes(q) || (it.f && norm(frName(it)).includes(q)));
const tileHTML = (it, badge) => { const s = st(it.id); return `<div class="gi" data-id="${esc(it.id)}">${posterSlot(it,'gimg')}${badge && NUM[s] ? `<i class="gs s-${s}">${RB(s)}</i>` : ''}</div>` };
const PLUS_TILE = `<button class="gi gplus" data-rate-more aria-label="Filme bewerten"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`;
const goRate = () => location.hash = '#entdecken';
/* Die Liste ist immer offen. Suche und Pfeil stehen fest darüber, der Pfeil klappt Filter und Sortieren auf.
   Cover kommen beim Scrollen nach und nach dazu, nicht alle auf einmal. */
const PROF = $('#v-profil .prof'), LHEAD = $('.lhead'), LSTEP = 36;
let listShown = LSTEP;
const listBase = () => profTab === 'loved' ? 'loved' : 'all';
function listNow(){
  const q = norm($('#lq').value), gN = listG.size, likes = profTab === 'likes';
  const every = likes ? likedIds().filter(it => !q || norm(it.t).includes(q) || norm(it.o).includes(q)) : listIds(listTab, q);
  const all = every.filter(kindOk);
  if (listSort) all.sort((a, b) => listSort === 'new' ? (b.y || 0) - (a.y || 0) : (a.y || 9999) - (b.y || 9999));
  lgCount = {}; all.forEach(it => (it.g||[]).forEach(g => lgCount[g] = (lgCount[g]||0) + 1));
  return {q, ids:gN ? all.filter(it => (it.g||[]).some(g => listG.has(g))) : all, plus:!likes && listTab === 'all' && !q && !gN && !listK && !listSort};
}
const listTiles = l => l.map(it => tileHTML(it, listTab === 'all' && profTab === 'list')).join('');
/* Inhalt eines Reiters, ohne ihn zu öffnen (beim Rüberziehen sieht man beide) */
function tabHTML(t){
  const was = [profTab, listTab, listK, listSort, listShown], g = [...listG], q = $('#lq').value;
  try{ profTab = t; listTab = listBase(); listK = listSort = ''; listShown = LSTEP; listG.clear(); $('#lq').value = ''; return listHTML() }
  finally{ [profTab, listTab, listK, listSort, listShown] = was; g.forEach(x => listG.add(x)); $('#lq').value = q }
}
function listHTML(){
  if (profTab === 'recent') return recentHTML();
  const {q, ids, plus} = listNow(), filtered = q || listG.size || listK || listTab !== listBase();
  return ids.length || plus ? (plus ? PLUS_TILE : '') + listTiles(ids.slice(0, listShown - plus))
    : filtered ? '<p class="hint" style="grid-column:1/-1">Nichts gefunden.</p>'
    : `<div class="pempty">${POPCORN}<b>Noch nichts hier.</b><small>${profTab === 'likes' ? 'Tipp bei „Für dich“ auf 🔖' : 'Filme, die dich umgehauen haben, bekommen 5 Popcorns'}</small></div>`;
}
function renderList(nodes){                                  // nodes = fertig rübergezogene Kacheln, werden nur übernommen
  const fill = () => { const L = $('#list'); if (nodes) L.replaceChildren(...nodes); else { L.innerHTML = listHTML(); fillPosters(L) } };
  $$('#ptabs button').forEach(b => b.classList.toggle('on', b.dataset.t === profTab));
  $('#ptabs').dataset.i = PTABS.indexOf(profTab);
  LHEAD.classList.toggle('rc', profTab === 'recent'); renderAllGo();
  if (profTab === 'recent') return fill();
  if (allMode) $('#alln').textContent = listIds('all', '').length;
  listNow(); const gN = listG.size;
  // Eine Zeile: Filter · Filme | Serien · Sortieren
  const fl = [listTab !== listBase() ? pkn(NUM[listTab]) : '', gN ? (gN === 1 ? esc([...listG][0]) : gN + ' Genres') : ''].filter(Boolean).join(' '), F2 = $('#lkind .fbtn2'), L = $('#lkind .lks'), so = $('#lkind .lsort');
  F2.classList.toggle('on', !!fl); F2.querySelector('span').innerHTML = fl || 'Filter'; F2.setAttribute('aria-label', 'Filter' + (fl ? ' (aktiv)' : ''));
  L.dataset.on = listK; L.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.k === listK); b.setAttribute('aria-pressed', b.dataset.k === listK) });
  so.classList.toggle('on', !!listSort); so.setAttribute('aria-label', 'Sortieren: ' + LSORT[listSort]);
  $('#lq').placeholder = profTab === 'likes' ? 'In deiner Watchlist suchen' : 'Titel suchen';
  $('#lexp').classList.toggle('filt', !!(gN || listK || listSort || listTab !== listBase()));
  fill();
}
PROF.addEventListener('scroll', () => {
  PROF.classList.toggle('stuck', PROF.scrollTop > 0 && LHEAD.offsetTop - PROF.scrollTop <= (parseFloat(getComputedStyle(LHEAD).top) || 0) + 1);
  if (profTab === 'recent' || PROF.scrollHeight - PROF.scrollTop - PROF.clientHeight > PROF.clientHeight * 1.5) return;
  const {ids, plus} = listNow(), have = listShown - plus; if (have >= ids.length) return;
  listShown += LSTEP;
  const L = $('#list'); L.insertAdjacentHTML('beforeend', listTiles(ids.slice(have, listShown - plus))); fillPosters(L);
}, {passive:true});
function listTools(on){ LHEAD.classList.toggle('exp', on); const b = $('#lexp'); b.setAttribute('aria-expanded', on) }
$('#lexp').onclick = () => { closeMenu(); listTools(!LHEAD.classList.contains('exp')) };
function listReset(){ listShown = LSTEP; listTab = listBase(); listG.clear(); listK = ''; listSort = ''; $('#lq').value = ''; $('#lqw').classList.remove('has') }
/* Nach oben zum Anfang der Liste, wenn man schon weiter unten ist (Suche und Filter bleiben oben kleben) */
const listTop = () => { const t = $('#v-profil .hero').offsetHeight - (parseFloat(getComputedStyle(LHEAD).top) || 0); if (PROF.scrollTop > t) PROF.scrollTop = t };
let lgCount = {}; const listG = new Set(), FEMO = Object.fromEntries([...RATE5].reverse().map(k => [k, NUM[k]]));
$('#lkind').innerHTML = `<button class="fbtn2" data-f="toggle" aria-haspopup="menu"><svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg><span>Filter</span></button>
  <div class="lks" data-on=""><i></i><button data-k="movie">Filme</button><button data-k="tv">Serien</button></div>
  <button class="lsort" data-sort aria-haspopup="menu"><svg viewBox="0 0 24 24"><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/></svg>Sortieren</button>`;
function setProfTab(t){
  if (t === profTab || !PTABS.includes(t)) return;
  const dir = PTABS.indexOf(t) > PTABS.indexOf(profTab) ? 1 : -1; profTab = t; listReset(); renderList(); listTop();
  $('#list').animate([{transform:`translateX(${dir * 40}px)`, opacity:0}, {transform:'none', opacity:1}], {duration:320, easing:'cubic-bezier(.2,.8,.2,1)'});
}
$('#ptabs').onclick = e => { const b = e.target.closest('button'); if (b) setProfTab(b.dataset.t) };
sheetDrag($('#sheet'), '.grab,#sheetc>h3', closeSheet);
sheetDrag($('.shp'), '.grab,.sht', shClose);
const listChanged = () => { listShown = LSTEP; renderList(); listTop() };
$('#lkind .lks').onclick = e => { const b = e.target.closest('button'); if (!b) return; listK = listK === b.dataset.k ? '' : b.dataset.k; listChanged() };   // nochmal tippen = wieder alles
menuButton($('#lkind .lsort'), () => Object.keys(LSORT).map(k => ({label:LSORT[k], on:k === listSort, act(){ listSort = k; listChanged() }})));
/* Filter: Bewertung und Genres in einem Menü. Bleibt offen, damit man mehrere Sachen antippen kann */
menuButton($('#lkind .fbtn2'), () => {
  const gl = [...new Set([...GENRES, ...Object.keys(lgCount)])].filter(g => lgCount[g] || listG.has(g));
  return [
    ...(listTab !== listBase() || listG.size ? [{label:'Filter zurücksetzen', danger:true, act(){ listTab = listBase(); listG.clear(); listChanged() }}, {gap:true}] : []),
    ...(profTab === 'list' ? [{head:'Bewertung'}, ...Object.keys(FEMO).map(k => ({html:pkn(NUM[k]), label:TABL[k], hint:tabCount(k), on:listTab === k, keep:true, act(){ listTab = listTab === k ? 'all' : k; listChanged() }})), {gap:true}] : []),
    {head:'Genre'}, ...gl.map(g => ({label:g, dot:gCol(g), hint:lgCount[g] || 0, on:listG.has(g), keep:true, act(){ listG.has(g) ? listG.delete(g) : listG.add(g); listChanged() }}))];
});
/* Lange drücken (oder Rechtsklick) auf einen Film: Kurzmenü wie auf dem iPhone-Homescreen */
[['#list', '.gi[data-id]'], ['#results', '.res[data-id]']].forEach(([box, sel]) => longPress($(box), sel, el => {
  const it = item(el.dataset.id); if (!it) return null;
  return [{label:'Öffnen', svg:'<path d="M9 4H5a1 1 0 0 0-1 1v4M15 4h4a1 1 0 0 1 1 1v4M9 20H5a1 1 0 0 1-1-1v-4M15 20h4a1 1 0 0 0 1-1v-4"/>', act(){ openDetail(it, box === '#results' ? null : el, box === '#results') }},
    ...(isWatched(it.id) ? [S.r[it.id].w > 0
        ? {label:'Aus „Zuletzt“ nehmen', svg:'<path d="M12 7v5l3 2M4.5 9a8 8 0 1 1-.4 4.5M4 4.5V9h4.5"/>', act(){ markSeen(it, false) }}
        : {label:'Zu „Zuletzt“', svg:'<path d="M12 7v5l3 2M4.5 9a8 8 0 1 1-.4 4.5M4 4.5V9h4.5"/>', act(){ markSeen(it, true) }}] : liked(it.id)
      ? [{gap:true}, {label:'Aus Watchlist entfernen', danger:true, svg:'<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>', act(){ askUnlike(it) }}]
      : [{label:'Zur Watchlist', svg:'<path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-4.2L5.5 21V4.5a1 1 0 0 1 1-1z"/>', act(){ const from = box === '#results' && posterBox(el.querySelector('.th'), it); setLike(it, true); if (from) flySeen(it, 'like', from, () => likeChanged(it)); else likeChanged(it) }}])];
}));
$('#lq').addEventListener('input', e => { $('#lqw').classList.toggle('has', !!e.target.value); listChanged() });
$('#lqx').onclick = () => { $('#lq').value = ''; $('#lqw').classList.remove('has'); listChanged(); $('#lq').focus() };
/* Einstellungen über das Zahnrad */
function restoreSet(){ const n = $('#setsrc'); if (n && n.parentNode !== $('.pbody')){ n.hidden = true; $('.pbody').appendChild(n) } }
$('#setbtn').onclick = () => {
  openSheet('<h3>Einstellungen</h3>');
  const n = $('#setsrc'); n.hidden = false; $('#sheetc').appendChild(n);
};
$('#list').onclick = e => { if (e.target.closest('[data-rate-more]')) return goRate(); const g = e.target.closest('.gi'); if (g) openDetail(item(g.dataset.id), g) };
/* ---------- Schwebendes Auswahl-Fenster (Glas, federt rein) ---------- */
document.querySelector('#app').insertAdjacentHTML('beforeend', `<div id="flt" class="flt" hidden><div class="fbox" role="dialog" aria-modal="true">
  <div class="fhead"><h3 id="fltt"></h3><div class="fhb"><button class="fok" id="fltok" hidden aria-label="Fertig"><svg viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19.5 7"/></svg></button><button class="dx" id="fltx" aria-label="Schließen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div></div>
  <label class="lq fsearch" id="fltsw"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="fltq" type="search" autocomplete="off"></label>
  <div class="fbody" id="fltb"></div></div></div>`);
let FLT = null, fltTok = 0, fltT = 0;
function openFloat(o){
  FLT = o;
  $('#fltt').textContent = o.title;
  $('#fltsw').hidden = !o.search; $('#fltq').value = ''; $('#fltok').hidden = true; $('#fltq').placeholder = o.placeholder || 'Suchen';
  const f = $('#flt'); f.hidden = false; f.classList.remove('out'); void f.offsetWidth; f.classList.add('on');
  fltDraw('');
  if (o.search) setTimeout(() => $('#fltq').focus(), 250);
}
function closeFloat(){
  const f = $('#flt'); if (f.hidden) return;
  f.classList.remove('on'); f.classList.add('out'); FLT = null; $('#fltq').blur();
  setTimeout(() => { if (!FLT){ f.hidden = true; f.classList.remove('out') } }, 280);
}
function fltDraw(q){
  if (!FLT) return;
  const tok = ++fltTok, box = $('#fltb');
  const r = FLT.render(q, html => { if (tok === fltTok && FLT){ box.innerHTML = html; fillPosters(box) } });
  if (typeof r === 'string'){ box.innerHTML = r; fillPosters(box) }
  if (!q) box.scrollTop = 0;
  $('#fltok').hidden = !(FLT.ok && FLT.ok());
}
$('#fltq').addEventListener('input', e => { clearTimeout(fltT); fltT = setTimeout(() => fltDraw(norm(e.target.value) ? e.target.value : ''), 220) });
const fltBack = () => FLT?.back ? FLT.back() : closeFloat();      // aus der Film-Suche geht es zurück zum Formular
$('#fltx').onclick = fltBack;
$('#fltok').onclick = () => FLT?.done?.();
$('#flt').addEventListener('click', e => { if (e.target.id === 'flt') return fltBack(); const p = e.target.closest('[data-pick]'); if (p && FLT) FLT.pick(p.dataset.pick, p) });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && FLT) fltBack() });

/* ---------- Lieblingsfilme & Lieblingsserien: Cover + gestrichelter Plus-Rahmen ---------- */
const FAV_MAX = 5, GEN_MAX = 6, SUB_MAX = 5;
const PLUS = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', XS = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>';
const MINUS = '<svg viewBox="0 0 24 24"><path d="M6.5 12h11"/></svg>';
const FAVK = {favs:{box:'#favs', tv:false, one:'Lieblingsfilm', what:'Film'}, favS:{box:'#favser', tv:true, one:'Lieblingsserie', what:'Serie'}};
function renderFavRow(f){
  const K = FAVK[f], favs = (S.profile[f] || []).map(item).filter(Boolean), box = $(K.box); if (!box) return;
  const card = cls => `class="fcard ${cls}"`;
  box.innerHTML = favs.map((it, i) => `<div ${card('fav eitem')} data-id="${esc(it.id)}">${posterSlot(it, 'fimg')}<button class="fx" data-rm="${esc(it.id)}" aria-label="Entfernen">${MINUS}</button></div>`).join('')
    + (favs.length < FAV_MAX ? `<button ${card('fadd')} aria-label="${K.one} hinzufügen">${PLUS}</button>` : '');
  fillPosters(box);
  fanLay(f);
}
/* Kartenfächer zum Durchwischen: p = welche Karte in der Mitte liegt. Ab 3 Karten geht es im Kreis, die äußerste wandert dabei hinter den anderen auf die andere Seite */
const FAN = {favs:{p:0}, favS:{p:0}};
const fanCards = f => { const b = $(FAVK[f].box), c = [...b.children]; return c.length < 2 ? c : c.filter(x => !x.classList.contains('fadd')) };
function fanLay(f){
  const F = FAN[f], c = fanCards(f), n = c.length, loop = n > 2, L = Math.floor(n / 2), R = n - 1 - L, plus = $(FAVK[f].box).querySelector('.fadd'); if (!n) return;
  if (!F.on && !loop) F.p = Math.max(0, Math.min(n - 1, F.p));
  const put = (el, x, d, z) => { el.style.cssText = `--o:${x.toFixed(3)};--a:${d.toFixed(3)};--y:${(x * x * 2.5 + Math.abs(x) * 2).toFixed(2)}%;z-index:${z || 50 - Math.round(d * 10) - (x > 0)}`; el.classList.toggle('r', x > 0) };
  c.forEach((el, i) => {
    let o = i - F.p, x = o, d = Math.abs(o), z = 0;
    if (loop){ o = ((o + L) % n + n) % n - L; x = o; d = Math.abs(o);
      if (o > R){ const k = o - R; x = R - (R + L) * k; d = R + (L - R) * k + Math.sin(k * Math.PI) * .8; z = 1 } }
    put(el, x, d, z);
  });
  // Das Plus wischt nicht mit: es liegt immer ganz rechts außen, die Filme bleiben dabei, wo sie sind
  if (plus && plus !== c[0]){ const x = loop ? R + 1 : n - F.p; put(plus, x, x) }
}
function fanGo(f, to, v){                                  // gleitet zur Karte und bleibt genau dort stehen, ohne Nachfedern
  const F = FAN[f]; let last = performance.now(); cancelAnimationFrame(F.raf);
  const step = now => {
    let t = Math.min(.05, Math.max(0, now - last) / 1000); last = now;
    for (; t > 0; t -= .005){ v += (-260 * (F.p - to) - 32.5 * v) * .005; F.p += v * .005 }
    const end = Math.abs(F.p - to) < .004 && Math.abs(v) < .05, n = fanCards(f).length;
    if (end) F.p = n > 2 ? (to % n + n) % n : to;
    fanLay(f); if (!end) F.raf = requestAnimationFrame(step);
  };
  F.raf = requestAnimationFrame(step);
}
function fanSwipe(f){
  const box = $(FAVK[f].box), F = FAN[f], STEP = 52; let g = null, eat = false;      // STEP: so viele Pixel wischt man pro Karte
  box.addEventListener('pointerdown', e => { eat = false; if (e.button > 0 || !e.isPrimary || fanCards(f).length < 2) return; g = {id:e.pointerId, x:e.clientX, y:e.clientY, l:[]} });
  box.addEventListener('pointermove', e => {
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    if (!F.on){
      if (Math.max(Math.abs(dx), Math.abs(e.clientY - g.y)) < 7) return;
      if (Math.abs(dx) <= Math.abs(e.clientY - g.y)) return g = null;
      cancelAnimationFrame(F.raf); F.on = true; g.p = F.p; g.x = e.clientX; try{ box.setPointerCapture(g.id) }catch{} return;
    }
    const n = fanCards(f).length; let p = g.p - dx / STEP;
    if (n < 3) p = p < 0 ? p * .3 : p > n - 1 ? n - 1 + (p - n + 1) * .3 : p;
    F.p = p; g.l.push([e.timeStamp, p]); if (g.l.length > 6) g.l.shift(); fanLay(f);
  });
  const up = e => {
    if (!g || g.id !== e.pointerId) return;
    const {p, l} = g; g = null; if (!F.on) return;
    F.on = false; eat = true; setTimeout(() => eat = false, 80);
    const a = l[0], b = l.at(-1), n = fanCards(f).length, v = a && b[0] > a[0] && e.timeStamp - b[0] < 80 ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0;
    let to = Math.round(F.p + v * .12); const from = Math.round(p);
    if (to === from && Math.abs(F.p - p) > .3) to += Math.sign(F.p - p);             // schon ein kurzer Wisch reicht für die nächste Karte
    if (n < 3) to = Math.max(0, Math.min(n - 1, to));
    fanGo(f, to, Math.max(-14, Math.min(14, v)));
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('click', e => { if (eat){ eat = false; e.stopImmediatePropagation(); e.preventDefault() } }, true);
}
/* Beim Öffnen vom Profil fächern sich die Karten einmal auf, Platz 1 liegt wieder in der Mitte */
let fanT = 0;
function fanDeal(){ for (const f in FAN){ cancelAnimationFrame(FAN[f].raf); FAN[f].p = 0; fanLay(f) }
  const f = $('.fans'); clearTimeout(fanT); f.classList.remove('deal'); void f.offsetWidth; f.classList.add('deal'); fanT = setTimeout(() => f.classList.remove('deal'), 900) }
function renderFavs(){ renderFavRow('favs'); renderFavRow('favS') }
function renderGenres(){
  const g = S.profile.favG || [], box = $('#genres');
  box.innerHTML = g.map(x => `<span class="gc top eitem gcol" style="--gc:${gCol(x)}">${esc(x)}<button class="fx" data-rm="${esc(x)}" aria-label="Entfernen">${MINUS}</button></span>`).join('')
    + (g.length < GEN_MAX ? `<button class="gadd">${PLUS}<span>${g.length ? '' : 'Genre'}</span></button>` : '');
  gaddPlace();
}
const pickTile = it => `<button class="ftile" data-pick="${esc(it.id)}"><div class="gi">${posterSlot(it, 'gimg')}</div><span>${esc(it.t)}</span><small>${esc(it.y || '')}${it.k === 'tv' ? ' · Serie' : ''}</small></button>`;
/* Suche in den Auswahl-Fenstern: erst was die App kennt, dann Wikipedia und TMDB dazu */
function pickSearch(q, later, kindOk, sel){
  const nq = norm(q), qw = nq.split(' ').filter(w => w.length >= 2);
  const pool = new Map([...CATALOG, ...Object.values(S.items).map(x => item(x.id)), ...POOL.values()].filter(kindOk).map(i => [i.id, i]));
  const loc = [...pool.values()].filter(it => !sel.includes(it.id)).map(it => [matchScore(it, nq, qw) + (isWatched(it.id) ? 15 : 0), it]).filter(x => x[0] > 15)
    .sort((a,b) => b[0]-a[0] || (b[1].pop||0)-(a[1].pop||0)).map(x => x[1]).reduce((l, it) => { if (l.length < 18 && !l.some(x => sameFilm(x, it))) l.push(it); return l }, []);
  const html = more => { const all = [...loc, ...(more || [])];
    return (all.length ? `<div class="fgrid">${all.map(pickTile).join('')}</div>` : '') + (more === null ? '<p class="hint">Suche weitere …</p>' : !all.length ? '<p class="hint">Nichts gefunden.</p>' : '') };
  if (q.length < 2) return html([]);
  const tm = S.key ? tmdbTitles(q).then(j => j.titles.filter(x => x.poster).slice(0, 12).map(x => { const y = knownTwin(x) || x; if (!item(y.id)) POOL.set(y.id, y); return y })).catch(() => []) : Promise.resolve([]);
  Promise.all([tm, Promise.race([smartRemote(q).catch(() => []), new Promise(r => setTimeout(() => r([]), 6000))])]).then(r => {
    const out = []; for (const i of r.flat()) if (kindOk(i) && !sel.includes(i.id) && ![...loc, ...out].some(x => x.id === i.id || sameFilm(x, i))) out.push(i);
    later(html(out.slice(0, 15)));
  });
  return html(null);
}
/* ---------- Plus bei „Zuletzt“: etwas nachtragen, das man geschaut hat ----------
   Zuerst kommt das Formular mit Popcorns, Tag und eigenen Bildern; oben antippen öffnet die Suche. Was man schon eingestellt hat (o), bleibt dabei stehen */
function logSearch(it0, o){
  openFloat({title:'Film auswählen', search:true, back:() => logForm(it0, o), placeholder:'Film oder Serie suchen …',
    render(q, later){
      if (norm(q)) return pickSearch(q, later, x => !!x, []);
      const wl = likedIds().slice(0, 9), now = [...POOL.values()].filter(x => isNew(x) && !st(x.id) && !liked(x.id) && !(x.y > new Date().getFullYear()) && !soonIds.has(x.id)).sort((a, b) => hype(b) - hype(a) || (b.pop || 0) - (a.pop || 0)).slice(0, 9);
      return [[wl, 'Deine Watchlist'], [now, 'Gerade angesagt']].filter(x => x[0].length).map(([l, t]) => `<div class="fsec">${t}</div><div class="fgrid">${l.map(pickTile).join('')}</div>`).join('') || '<p class="hint">Such oben nach einem Film oder einer Serie.</p>';
    },
    pick(id){ const it = item(id); if (it) logForm(it, o) }});
}
function logForm(it = null, o = {r:'', t:Date.now(), ph:[]}){                 // ph: [{b = Bild, u = Vorschau}]
  const have = it ? phList(it.id).length : 0; let busy = false;
  if (it && !o.r && WATCH(st(it.id))) o.r = st(it.id);
  const free = () => o.ph.forEach(x => URL.revokeObjectURL(x.u));
  const sync = () => {
    const b = $('#fltb'); b.querySelectorAll('[data-pick^="r:"]').forEach(x => { const on = x.dataset.pick === 'r:' + o.r; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on) });
    b.querySelector('.evb').classList.toggle('has', !!o.r); b.querySelector('.evgo').disabled = !it || !o.r; b.querySelector('.rcd small').textContent = o.t ? agoDay(o.t) : 'Ohne Datum';
    b.querySelector('.phrow').innerHTML = o.ph.map((x, i) => `<div><i class="phi" style="background-image:url('${x.u}')"></i><button class="phx" data-pick="x:${i}" aria-label="Bild entfernen">${XS}</button></div>`).join('') + `<button class="pha" data-pick="add" aria-label="Bild hinzufügen">${PLUS}</button>`;
  };
  openFloat({title:'Eintragen', search:false, back(){ free(); closeFloat() },
    render:() => `<button class="evf${it ? '' : ' none'}" data-pick="film"><div class="evp">${it ? posterSlot(it, 'gimg') : PLUS}</div><span>${it ? `<b>${esc(it.t)}</b><small>${[it.y, typeName(it)].filter(Boolean).map(esc).join(' · ')}</small>` : '<b>Film auswählen</b><small>oder eine Serie</small>'}</span><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
      <div class="evb">${RATE5.map(k => `<button data-pick="r:${k}" aria-label="${NUM[k]} von 5 Popcorns">${ICON[k]}</button>`).join('')}</div>
      <div class="evr"><span>Datum</span><button class="rcd" data-pick="date" aria-haspopup="dialog"><small></small><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button></div>
      <div class="evr"><span>Bilder</span></div><div class="phrow"></div>
      <button class="btn big evgo" data-pick="ok">Eintragen</button>`,
    async pick(x, el){
      if (busy) return;
      if (x === 'film') return logSearch(it, o);
      if (x.startsWith('r:')){ o.r = x.slice(2); burst(el, o.r); return sync() }
      if (x === 'date') return openCal(el, o.t, t => { o.t = t; if ($('#fltb .evgo')) sync() });
      if (x === 'add') return phPick(PH_MAX - have - o.ph.length, l => { if (!$('#fltb .evgo')) return; o.ph.push(...l.map(b => ({b, u:URL.createObjectURL(b)}))); sync() });
      if (x.startsWith('x:')){ URL.revokeObjectURL(o.ph.splice(+x.slice(2), 1)[0]?.u); return sync() }
      if (x !== 'ok' || !it || !o.r) return;
      busy = true; const from = posterBox($('#fltb .evp'), it);
      setStatus(it, o.r, true); S.r[it.id].w = o.t || 0; save();                      // ohne Datum → nur in die Sammlung, nicht zu „Zuletzt“
      if (o.ph.length) await phAdd(it.id, o.ph.map(p => p.b));
      free(); closeFloat(); cleanDeck();
      if (!recentIds().includes(it.id)) toast('Eingetragen – liegt in deiner Sammlung');
      flySeen(it, o.r, from, () => { if (cur === 'profil') renderProfile() }).then(() => afterRate(it, o.r));
    }});
  sync();
}
$('#addseen').onclick = () => logForm();
function openFavPicker(f){
  const K = FAVK[f], kindOk = it => it && (it.k === 'tv') === K.tv;
  openFloat({title:`${K.one} hinzufügen`, search:true, placeholder:`${K.what} suchen …`,
    render(q, later){
      const sel = S.profile[f] || [];
      const nq = norm(q);
      if (!nq){
        const l = Object.entries(S.r).filter(([id,r]) => WATCH(r.s) && !sel.includes(id)).sort((a,b) => (b[1].s==='loved') - (a[1].s==='loved') || b[1].at - a[1].at).map(([id]) => item(id)).filter(kindOk).slice(0, 60);
        return l.length ? `<div class="fsec">${K.tv ? 'Deine Serien' : 'Deine Filme'}</div><div class="fgrid">${l.map(pickTile).join('')}</div>` : `<p class="hint">Such oben nach deiner ${K.one}.</p>`.replace('deiner Lieblingsfilm', 'deinem Lieblingsfilm');
      }
      return pickSearch(q, later, kindOk, sel);
    },
    pick(id){
      const it = item(id); if (!it) return;
      if (!CAT.has(id) && !S.items[id]) S.items[id] = slim(it);
      (S.profile[f] ||= []).includes(id) || S.profile[f].push(id);
      touchP(f); save(); dirty = true; closeFloat(); FAN[f].p = S.profile[f].indexOf(id); renderFavRow(f);      // die neue Karte liegt gleich in der Mitte
    }});
}
/* Bearbeiten wie auf dem iPhone-Homescreen: Es wackelt, Minus entfernt, Plus fügt hinzu.
   Lange drücken gilt nur für den Bereich unter dem Finger, der Stift unter dem Zahnrad für Filme, Serien, Genres und Abos zusammen. Ist ein Bereich noch leer, steht sein Plus immer da. */
const EBOX = ['#favs', '#favser', '#genres', '#subs'];
const anyEdit = () => EBOX.some(q => $(q).classList.contains('edit'));
function setEdit(on, box){                               // mit box nur dieser Bereich, sonst alle
  for (const q of EBOX) $(q).classList.toggle('edit', on && (!box || $(q) === box));
  const all = on && !box, b = $('#editbtn'); b.classList.toggle('on', all); b.setAttribute('aria-pressed', all); b.setAttribute('aria-label', all ? 'Fertig' : 'Profil bearbeiten');
  gaddPlace();
}
$('#editbtn').onclick = () => setEdit(!$('#editbtn').classList.contains('on'));
/* Das Genre-Plus schwebt neben dem letzten Genre, damit sich beim langen Drücken nichts verschiebt (kein Platz daneben → klein an dessen Ecke) */
function gaddPlace(){
  const b = $('#genres .gadd'), l = b?.previousElementSibling; if (!l || !$('#genres').classList.contains('edit')) return;
  const x = l.offsetLeft + l.offsetWidth, fits = x + 7 + 28 <= l.offsetParent.clientWidth - 6, z = fits ? 28 : 22;
  b.style.cssText = `width:${z}px;height:${z}px;left:${fits ? x + 7 : x - 13}px;top:${l.offsetTop + (fits ? (l.offsetHeight - z) / 2 : l.offsetHeight - 13)}px`;
}
function editable(box, onTap, onRemove){
  let t = 0, p = null, long = false;
  const stop = () => { clearTimeout(t); p = null };
  box.addEventListener('pointerdown', e => {
    long = false; if (box.classList.contains('edit') || !e.target.closest('.eitem')) return;
    p = {x:e.clientX, y:e.clientY};
    clearTimeout(t); t = setTimeout(() => { long = true; p = null; setEdit(true, box); try{ navigator.vibrate?.(12) }catch{} }, 450);
  });
  box.addEventListener('pointermove', e => { if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) stop() });
  box.addEventListener('pointerup', stop); box.addEventListener('pointercancel', stop);
  box.addEventListener('contextmenu', e => e.preventDefault());
  box.addEventListener('click', e => {
    if (long){ long = false; return }
    const rm = e.target.closest('[data-rm]'), ed = box.classList.contains('edit');
    if (rm && ed){ rm.closest('.eitem').classList.add('bye'); setTimeout(() => onRemove(rm.dataset.rm), 200); return }
    if (ed){ if (!e.target.closest('.fadd,.gadd,.add')) return; setEdit(false) }
    onTap(e);
  });
}
// Tipp irgendwo anders → fertig mit Wackeln
document.addEventListener('pointerdown', e => { if (anyEdit() && !e.target.closest('#editbtn') && !e.target.closest('.eitem,.fadd,.gadd,.sframe')?.closest('.edit')) setEdit(false) }, true);
for (const f of Object.keys(FAVK)) fanSwipe(f), editable($(FAVK[f].box), e => {
  if (e.target.closest('.fadd')) return openFavPicker(f);
  const x = e.target.closest('.fav'); if (x) openDetail(item(x.dataset.id), x);
}, id => { S.profile[f] = (S.profile[f] || []).filter(x => x !== id); touchP(f); save(); dirty = true; renderFavRow(f) });
function allGenres(){
  const n = {};
  [...CATALOG, ...POOL.values()].forEach(it => (it.g||[]).forEach(g => n[g] = (n[g]||0) + 1));
  return Object.entries(n).filter(([,c]) => c >= 3).sort((a,b) => b[1]-a[1]).map(([g]) => g).slice(0, 30);
}
editable($('#genres'), e => {
  if (!e.target.closest('.gadd')) return;
  openFloat({title:'Lieblingsgenre hinzufügen', search:true, placeholder:'Genre suchen …',
    render(q){
      const sel = S.profile.favG || [], nq = norm(q);
      const l = allGenres().filter(g => !sel.includes(g) && (!nq || norm(g).includes(nq)));
      return l.length ? `<div class="fchips">${l.map(g => `<button class="fchip gch" data-pick="${esc(g)}" style="--gc:${gCol(g)}">${esc(g)}</button>`).join('')}</div>` : '<p class="hint">Nichts gefunden.</p>';
    },
    pick(g){ (S.profile.favG ||= []).includes(g) || S.profile.favG.push(g); touchP('favG'); save(); dirty = true; closeFloat(); renderGenres() }});
}, g => { S.profile.favG = (S.profile.favG || []).filter(x => x !== g); touchP('favG'); save(); dirty = true; renderGenres() });

/* ---------- Streaming-Abos: kleine Rahmen links neben dem Profilbild, ein Anbieter pro Rahmen ---------- */
const provLogo = x => 'https://image.tmdb.org/t/p/w154' + x.l;
function renderSubs(){
  const s = S.profile.subs || [];
  $('#subs').innerHTML = s.map((id, i) => { const x = PROVIDERS.find(p => p.id === id); return x ? `<div class="swrap eitem"><button class="sframe on" data-i="${i}" title="${esc(x.n)}" aria-label="${esc(x.n)} ändern"><img src="${provLogo(x)}" alt=""></button><button class="fx" data-rm="${id}" aria-label="Entfernen">${MINUS}</button></div>` : '' }).join('')
    + (s.length < SUB_MAX ? `<button class="sframe add" style="--c:${s.length % 3};--r:${Math.floor(s.length / 3)}" data-i="${s.length}" title="Abo hinzufügen" aria-label="Abo hinzufügen">${PLUS}</button>` : '');
}
/* Abos geändert: War bei „Für dich“ nach allen eigenen Abos gefiltert, zieht der Filter mit */
function subsSet(s){
  const old = S.profile.subs || [], all = old.length && old.every(x => FYG.includes('pv:' + x));
  S.profile.subs = s; touchP('subs');
  if (all){ FYG = [...new Set([...FYG.filter(t => !old.includes(t.slice(3)) || !isPv(t)), ...s.map(x => 'pv:' + x)])]; S.fyGs = FYG.filter(isPv);
    for (const k in FYS) delete FYS[k]; recs = []; fyRest = []; fyIdx = 0; $('#fy').innerHTML = '' }
  save(); renderSubs(); if (cur === 'fuerdich') renderFY(true);
}
editable($('#subs'), e => {
  const b = e.target.closest('.sframe'); if (!b) return;
  const i = +b.dataset.i, s = [...(S.profile.subs || [])], curId = s[i];
  openFloat({title: curId ? 'Abo ändern' : 'Welches Abo hast du?', search:false,
    render(){
      return `<div class="plist">${PROVIDERS.filter(x => x.id === curId || !s.includes(x.id)).map(x => `<button class="prow ${x.id === curId ? 'on' : ''}" data-pick="${x.id}"><img src="${provLogo(x)}" alt="">${esc(x.n)}</button>`).join('')}</div>`
        + (curId ? `<button class="prow rm" data-pick="">Abo entfernen</button>` : '');
    },
    pick(id){
      if (!id) s.splice(i, 1); else if (curId) s[i] = id; else s.push(id);
      closeFloat(); subsSet(s);
    }});
}, id => subsSet((S.profile.subs || []).filter(x => x !== id)));

$('#pname').onchange = e => { S.profile.name = e.target.value.trim(); touchP('name'); save(); renderProfile() };
/* Verschwommene Poster-Wand hinter dem Profilbild */
let mosaicKey = '';
function renderMosaic(w){
  // bei jedem Öffnen der App neu gemischt: zufällige Auswahl aus Geschautem/Gefeiertem (Gefeiertes etwas öfter), zufällige Reihenfolge
  const setKey = w.map(i => i.id).sort().join();
  if (setKey === mosaicKey) return;
  mosaicKey = setKey;
  const pick = w.map(it => [Math.random() ** (1 / (st(it.id) === 'loved' || S.profile.favs?.includes(it.id) || S.profile.favS?.includes(it.id) ? 2 : 1)), it]).sort((a,b) => b[0] - a[0]).map(x => x[1]).slice(0, 18);
  const fill = pick.length < 12 ? CATALOG.filter(c => !pick.includes(c)).sort(() => Math.random() - .5).slice(0, 12 - pick.length) : [];
  const list = [...pick, ...fill];
  for (let i = list.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]] }
  // lückenlos auffüllen: Muster wiederholen (versetzt, damit gleiche Cover nicht nebeneinander stehen)
  const base = list.length;
  for (let i = 0; list.length < 54; i++) list.push(list[(i * 7 + 3) % base]);
  $('#mosaic').innerHTML = list.map(it => `<span data-mid="${esc(it.id)}"></span>`).join('');
  $('#mosaic').querySelectorAll('[data-mid]').forEach(el => poster(item(el.dataset.mid), false).then(u => { if (u) el.style.backgroundImage = `url("${u}")` }));
}

/* Profilbild antippen: das ganze Foto, wie es hochgeladen wurde (eigenes Format, echte Kanten, volle Breite), darunter „Bearbeiten“. Es wächst aus dem runden Bild und schrumpft beim Schließen dahin zurück.
   Das unveränderte Original liegt nur auf diesem Gerät (IndexedDB 'avorig', zu groß für die Cloud); andere Geräte zeigen die Fassung aus S.profile.avatar */
document.querySelector('#app').insertAdjacentHTML('beforeend', '<div id="avv" class="avv" hidden role="dialog" aria-modal="true" aria-label="Profilbild"><button class="dx" data-x aria-label="Schließen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button><img alt="Profilbild"><button class="aved" data-e><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>Bearbeiten</button></div>');
const AVV = $('#avv'), avI = AVV.querySelector('img'); let avOn = false;
const avFit = () => { const W = Math.min(AVV.clientWidth, 620), H = AVV.clientHeight * .7, k = Math.min(W / avI.naturalWidth, H / avI.naturalHeight); avI.style.width = avI.naturalWidth * k + 'px'; avI.style.height = avI.naturalHeight * k + 'px' };
function avMove(open){
  const r = $('#avimg').getBoundingClientRect(), f = avI.getBoundingClientRect(), m = Math.min(f.width, f.height), k = r.width / m;
  const small = {transform:`translate(${r.left + r.width / 2 - f.left - f.width / 2}px,${r.top + r.height / 2 - f.top - f.height / 2}px) scale(${k})`, clipPath:`inset(${(f.height - m) / 2}px ${(f.width - m) / 2}px round ${m / 2}px)`}, big = {transform:'none', clipPath:'inset(0px 0px round 0px)'};
  return avI.animate(open ? [small, big] : [big, small], {duration:open ? 380 : 280, easing:open ? 'cubic-bezier(.2,.9,.25,1)' : 'cubic-bezier(.4,0,.2,1)', fill:open ? 'none' : 'forwards'});
}
/* Erst ist sofort die gespeicherte Fassung da, dann wird unbemerkt das scharfe Original eingesetzt */
let avN = 0, avUrl = '';
const avDrop = () => { avN++; if (avUrl){ URL.revokeObjectURL(avUrl); avUrl = '' } };
async function avSharp(ms){
  avDrop(); const n = avN, soon = new Promise(r => setTimeout(r, ms)), o = await idb.get('avorig');
  if (n !== avN || !o || o.of !== S.profile.avatar) return;            // auf einem anderen Gerät geändert → das Original gehört zu einem alten Bild
  const url = URL.createObjectURL(new Blob([o.buf], {type:o.type})), im = new Image(); im.src = url;
  try{ await im.decode(); await soon }catch{ return URL.revokeObjectURL(url) }
  if (n !== avN) return URL.revokeObjectURL(url);
  avUrl = url; avI.src = url;
}
async function avOpen(){
  avI.src = S.profile.avatar; try{ await avI.decode() }catch{ return }
  avSharp(400); avOn = true; AVV.hidden = false; avFit(); $('#avimg').style.visibility = 'hidden'; avMove(true); void AVV.offsetWidth; AVV.classList.add('on');
}
function avClose(){
  if (!avOn) return; avOn = false; AVV.classList.remove('on');
  const a = avMove(false); setTimeout(() => { a.cancel(); $('#avimg').style.visibility = ''; if (!avOn){ AVV.hidden = true; avDrop() } }, 280);
}
$('#avwrap').onclick = () => S.profile.avatar ? avOpen() : $('#avfile').click();
AVV.onclick = e => { if (e.target.closest('[data-e]')) $('#avfile').click(); else if (e.target !== avI) avClose() };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && avOn){ e.stopImmediatePropagation(); avClose() } }, true);
$('#avfile').onchange = e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const img = new Image();
  img.onerror = () => { URL.revokeObjectURL(img.src); toast('Das Bild lässt sich nicht öffnen – nimm ein anderes') };
  img.onload = async () => {
    // Fassung für Kreis und Cloud: ganzes Foto im eigenen Format, der Kreis zeigt davon die Mitte
    const c = document.createElement('canvas'), k = Math.min(1, 1280 / Math.max(img.width, img.height)), x = c.getContext('2d'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', .84), buf = await f.arrayBuffer().catch(() => null);
    S.profile.avatar = url; touchP('avatar'); save(); renderProfile();
    await idb.set('avorig', buf && {of:url, type:f.type, buf});
    if (avOn){ avI.src = S.profile.avatar; avI.decode().then(() => { avFit(); avI.animate([{opacity:0}, {opacity:1}], 220); avSharp(230) }).catch(() => {}) }
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(f);
};
$('#savekey').onclick = async () => {
  const v = $('#tmdbkey').value.trim();
  if (v.startsWith('••')) return;
  const old = S.key; S.key = v; const msg = $('#keymsg');
  if (!v){ save(); msg.textContent = 'Schlüssel entfernt.'; renderProfile(); return }
  msg.textContent = 'Prüfe …';
  try{ await tmdb('/configuration'); save(); msg.textContent = 'Verbunden! Suche und Empfehlungen nutzen jetzt TMDB.'; renderProfile(); loadTrending(); tmdbRecs() }
  catch{ S.key = old; msg.textContent = 'Der Schlüssel funktioniert leider nicht.' }
};
$('#export').onclick = () => {
  const data = JSON.stringify({profile:{...S.profile, avatar:''}, r:S.r, items:S.items, sn:S.sn});
  openSheet(`<h3>Deine Daten</h3><p class="hint">Kopiere den Text, um ihn auf einem anderen Gerät einzufügen.</p><textarea readonly id="exta">${esc(data)}</textarea><div class="dlgb"><button class="btn" id="excopy">Kopieren</button></div>`);
  $('#excopy').onclick = async () => { try{ await navigator.clipboard.writeText(data); toast('Kopiert') }catch{ $('#exta').select(); toast('Markiert – jetzt kopieren') } };
};
$('#import').onclick = () => {
  openSheet(`<h3>Daten einfügen</h3><textarea id="imta" placeholder="Hier einfügen …"></textarea><div class="dlgb"><button class="btn ghost" id="imx">Abbrechen</button><button class="btn" id="imok">Übernehmen</button></div>`);
  $('#imx').onclick = closeSheet;
  $('#imok').onclick = () => {
    try{
      const d = JSON.parse($('#imta').value);
      if (!d.r) throw 0;
      Object.assign(S.r, d.r); Object.assign(S.items, d.items||{}); mergeSn(d.sn);
      if (d.profile){ S.profile.name = d.profile.name || S.profile.name; S.profile.subs = d.profile.subs || S.profile.subs }
      save(); dirty = true; closeSheet(); renderProfile();
    }catch{ toast('Das sieht nicht nach FilmSwipe-Daten aus') }
  };
};
$('#reset').onclick = () => {
  confirmBox({title:'Wirklich alles löschen?', text:'Profil, Listen und Bewertungen werden aus diesem Browser entfernt. Das kann nicht rückgängig gemacht werden.', yes:'Alles löschen', no:'Abbrechen', async ok(){
    try{ localStorage.removeItem('fs_state'); localStorage.removeItem('fs_qh'); localStorage.removeItem('fs_phq') }catch{} await idb.set('avorig', null);
    for (const l of Object.values(S.ph || {})) for (const p in l) await idb.set('ph:' + p, null);
    // bewusst zurückgesetzt: leere Sicherung schreiben, damit nichts automatisch zurückkommt (alte Stände bleiben im Ordner backup/)
    if (BACKUP) await fetch('/api/backup', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({r:{}, items:{}, profile:{name:'',avatar:'',subs:[]}})}).catch(() => {});
    location.hash = ''; location.reload() }});
};

/* ---------- Toast & Navigation ---------- */
let tt;
setTimeout(() => { const n = sessionStorage.getItem('fs_restored'); if (n){ sessionStorage.removeItem('fs_restored'); } }, 600);
/* Nur für Fehler und Hinweise, die man sonst nirgends sieht (klein, unten). Keine Bestätigungen: der Nutzer will sie nicht. */
function toast(m){ const t = $('#toast'); t.textContent = m.replace(/&amp;/g,'&'); t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2400) }
/* „entdecken“ (Filme bewerten) ist eine Unterseite vom Profil, erreichbar über die Plus-Kachel in der Liste */
const navOf = v => v === 'entdecken' ? 'profil' : v;
if (location.hash === '#entdecken') window.history.replaceState(null, '', '#fuerdich');      // App startet immer bei „Für dich“ (auch alte Startbildschirm-Symbole)
const VIEWS = ['entdecken','fuerdich','suche','profil'];
/* „Filme bewerten“ verlassen: vom linken Rand (oder neben der Karte) nach rechts wischen, Pfeil oben links oder Esc */
let rateFrom = 'profil';
function exitRate(dx = 0){
  if (cur !== 'entdecken' || exitRate.on) return;
  exitRate.on = true;
  const v = $('#v-entdecken'); $('#v-' + rateFrom).classList.add('under');
  const done = () => { if (!exitRate.on) return; exitRate.on = false; location.replace('#' + (rateFrom === 'profil' && allMode ? 'gesehen' : rateFrom)) };
  v.animate([{transform:`translateX(${dx}px)`}, {transform:'translateX(100%)'}], {duration:240, easing:'cubic-bezier(.3,.7,.3,1)', fill:'forwards'});
  setTimeout(done, 230);
}
$('.rback').onclick = e => { e.preventDefault(); exitRate() };
{
  const v = $('#v-entdecken'); let d = null, noClick = false;
  v.addEventListener('pointerdown', e => {
    if (e.button > 0 || exitRate.on) return;
    const edge = e.clientX - v.getBoundingClientRect().left <= 30;
    if (!edge && e.target.closest('.cardx')) return;                       // auf der Karte selbst = bewerten
    if (edge && e.target.closest('.cardx')) e.stopPropagation();
    d = {id:e.pointerId, x0:e.clientX, y0:e.clientY, t0:e.timeStamp, on:false, dx:0};
  }, true);
  v.addEventListener('pointermove', e => {
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.on){
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)){ d = null; return }
      if (dx < 10) return;
      d.on = true; $('#v-' + rateFrom).classList.add('under'); try{ v.setPointerCapture(d.id) }catch{}
    }
    d.dx = Math.max(0, dx); v.style.transform = `translateX(${d.dx}px)`;
  });
  const end = e => {
    if (!d || d.id !== e.pointerId) return;
    const g = d; d = null; if (!g.on) return;
    noClick = true; setTimeout(() => noClick = false, 80);
    if (e.type === 'pointerup' && (g.dx > v.clientWidth * .28 || (g.dx > 48 && g.dx / Math.max(1, e.timeStamp - g.t0) > .5))) return exitRate(g.dx);
    v.style.transform = '';
    v.animate([{transform:`translateX(${g.dx}px)`}, {transform:'none'}], {duration:240, easing:'cubic-bezier(.2,.85,.25,1)'}).onfinish = () => { if (cur === 'entdecken') $('#v-' + rateFrom).classList.remove('under') };
  };
  v.addEventListener('pointerup', end); v.addEventListener('pointercancel', end); v.addEventListener('selectstart', e => { if (d) e.preventDefault() });
  v.addEventListener('click', e => { if (noClick){ e.stopPropagation(); e.preventDefault() } }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur === 'entdecken' && !detIt && !$('#sheet').classList.contains('on')) exitRate() });
}
function refreshView(){
  if (cur === 'entdecken') renderDeck();
  if (cur === 'fuerdich') renderFY(true);
  if (cur === 'profil') renderProfile();
  if (cur === 'suche') search($('#q').value);
}
function route(){
  const h = location.hash.slice(1), v = h === 'gesehen' ? 'profil' : VIEWS.includes(h) ? h : 'fuerdich';
  setEdit(false);
  closeSheet();
  const prev = cur; cur = v;
  if (prev !== v) sOpen = false;                                // Suche beginnt wieder in der Mitte (außer es steht noch was drin)
  const re = $('#v-entdecken'); re.getAnimations().forEach(a => a.cancel()); re.style.transform = '';
  $$('.view.under').forEach(x => x.classList.remove('under'));
  $('#app').classList.toggle('rating', v === 'entdecken');
  if (v === 'entdecken' && prev && prev !== v){
    rateFrom = prev === 'fuerdich' ? 'fuerdich' : 'profil';
    $('.rback span').textContent = rateFrom === 'fuerdich' ? 'Für dich' : allMode ? 'Sammlung' : 'Profil';
    const u = $('#v-' + rateFrom); u.classList.add('under');
    re.animate([{transform:'translateX(100%)'}, {transform:'none'}], {duration:340, easing:'cubic-bezier(.2,.85,.25,1)'}).onfinish = () => u.classList.remove('under');
  }
  $$('.view').forEach(x => x.classList.toggle('on', x.id === 'v-'+v));
  dekoRun();
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === navOf(v)));
  placePill();
  if (v === 'entdecken'){ cleanDeck(); fillDeck() }
  if (v === 'fuerdich'){ renderFY(true); fyFame(); tmdbRecs(); fyEnrichSoon() }   // wie TikTok: man landet wieder beim selben Film
  if (v === 'suche' && !(swiped && $('#results').children.length && resSig === rateSig())) search($('#q').value);
  if (v === 'profil' && !swiped){ if (prev !== v && prev !== 'entdecken'){ listReset(); listTools(false); PROF.scrollTop = 0; fanDeal() } const ani = setAll(h === 'gesehen'); renderProfile(); ani?.(); if (prev !== v || ani) $('#allgo').animate([{transform:'translate(-50%,70px) scale(.85)', opacity:0}, {transform:'translate(-50%,-5px) scale(1.02)', opacity:1, offset:.65}, {transform:'translate(-50%,0)', opacity:1}], {duration:520, delay:prev !== v ? 180 : 60, easing:'cubic-bezier(.2,.8,.3,1)', fill:'backwards'}) }
}
/* Neu laden: Inhalt schrumpft weg, Lade-Kreis, neue Titel wachsen rein – erst wenn deren Cover geladen sind */
/* Popcorn wie beim Emoji: bauschige weiße Wölkchen, goldene Schale, Glanzpunkte.
   Mehrere Varianten, damit jedes Korn anders aussieht. */
/* Popcorn wie auf einem Foto: große, cremig-gelbe Blüten-Lappen mit Schatten in den Falten,
   eine goldene Kern-Schale in einem Lappen und die typische wabenartige Struktur. */
const POPS = [
  {p:[[-4.6,-3.4,5.6,4.4,-35],[3.8,-4.2,5,4.2,30],[-1,2.6,6.6,5.4,0],[5.6,2.2,4.2,3.8,60]], k:[-4.4,-3.6,2.8,2.2,-35], w:[-1,3.4]},
  {p:[[-3.6,-1.4,6,5,-20],[4.2,-3,5.2,4.4,40],[2.4,3.8,5.6,4.6,10],[-5.4,3.6,3.8,3.2,-50]], k:[4,-3.2,2.6,2,40], w:[-1.6,-.8]},
  {p:[[0,-4.4,5.8,4.6,0],[-5,.8,5,4.4,-60],[4.8,1.2,5.2,4.4,55],[0,4,5.8,4.4,0]], k:[0,-4.6,2.8,2.1,0], w:[.4,3.6]},
  {p:[[-3,-3,6.4,5.4,-15],[4.6,-1,5,4.4,35],[-.6,4,5.4,4.2,-5],[5.4,4.4,3.4,3,20]], k:[-3.4,-3.4,3,2.3,-15], w:[4.4,-1]},
  {p:[[-4.4,-2,5.4,4.6,-40],[2,-5,5,4.2,15],[5.2,1.6,4.8,4.2,70],[-1.2,3.6,6.2,4.8,5]], k:[2,-5.2,2.6,2,15], w:[-1.6,3.6]},
  {p:[[-3.8,-3.6,5.2,4.4,-30],[3.4,-3.8,5.2,4.4,30],[-4.4,3,5,4.2,-25],[3.8,3.4,5.6,4.6,25]], k:[3.4,3.6,2.8,2.2,25], w:[-3.6,-3.4]},
];
function popG(v){
  const p = POPS[v % POPS.length], e = ([x,y,rx,ry,r], f, extra='') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${r} ${x} ${y})" ${f} ${extra}/>`;
  const [kx, ky, krx, kry, kr] = p.k, [wx, wy] = p.w;
  const comb = [[-1.6,-1.2],[0,-1.4],[1.6,-1.2],[-.8,0],[.8,0],[-1.6,1.2],[0,1.4],[1.6,1.2]].map(([dx,dy]) => `<circle cx="${(wx+dx*1.25).toFixed(1)}" cy="${(wy+dy*1.25).toFixed(1)}" r=".85"/>`).join('');
  return `
    <g fill="#9c6a1e" opacity=".28" transform="translate(.4 .8)">${p.p.map(q => e(q, '')).join('')}</g>
    <g stroke="#dcb35c" stroke-width=".55">${p.p.map(q => e(q, 'fill="url(#pkP)"')).join('')}</g>
    <g fill="none" stroke="#e2bd6a" stroke-width=".5" opacity=".8">${p.p.map(([x,y,rx,ry,r]) => `<path d="M${(x-rx*.55).toFixed(1)} ${(y+ry*.35).toFixed(1)} q${(rx*.55).toFixed(1)} ${(ry*.5).toFixed(1)} ${(rx*1.1).toFixed(1)} 0" transform="rotate(${r} ${x} ${y})"/>`).join('')}</g>
    <g fill="#f2d68e" opacity=".55">${comb}</g>
    ${p.p.slice(0, 3).map(([x,y,rx,ry,r]) => `<ellipse cx="${(x-rx*.3).toFixed(1)}" cy="${(y-ry*.45).toFixed(1)}" rx="${(rx*.3).toFixed(1)}" ry="${(ry*.16).toFixed(1)}" transform="rotate(${r-20} ${x} ${y})" fill="#fff" opacity=".9"/>`).join('')}
    <g transform="rotate(${kr} ${kx} ${ky})"><ellipse cx="${kx}" cy="${ky}" rx="${krx+.7}" ry="${kry+.6}" fill="#fbe9b0" stroke="#d9ae55" stroke-width=".45"/><ellipse cx="${kx}" cy="${ky+.2}" rx="${krx*1.12}" ry="${kry*1.12}" fill="url(#pkK)"/><path d="M${kx-krx*.9} ${ky-kry*.2} q${krx*.9} ${-kry*1.1} ${krx*1.8} 0" fill="none" stroke="#fff3c4" stroke-width=".7" stroke-linecap="round" opacity=".9"/></g>`;
}
const popSVG = (v, cls='') => `<svg class="${cls}" viewBox="-12 -11 24 23">${popG(v)}</svg>`;
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute;top:0;left:0" aria-hidden="true"><defs>
  <radialGradient id="pkP" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#fffbea"/><stop offset=".45" stop-color="#fcefbc"/><stop offset=".8" stop-color="#f4dc8e"/><stop offset="1" stop-color="#e2bd66"/></radialGradient>
  <radialGradient id="pkK" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#ffc53a"/><stop offset=".6" stop-color="#f0a524"/><stop offset="1" stop-color="#c97d12"/></radialGradient>
</defs></svg>`);
function popSpinner(){
  const n = 8;
  return Array.from({length:n}, (_, i) => {
    const a = i / n * Math.PI * 2 - Math.PI / 2, x = 50 + Math.cos(a) * 35, y = 50 + Math.sin(a) * 35;
    return `<g opacity="${(.22 + .78 * i / (n - 1)).toFixed(2)}"><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(i * 53) % 360}) scale(${(.9 + (i % 3) * .07).toFixed(2)})">${popG(i)}</g></g>`;
  }).join('');
}
document.querySelectorAll('.rspin').forEach(el => el.innerHTML = `<svg viewBox="0 0 100 100">${popSpinner()}</svg>`);
/* Symbol von „Für dich“: rot-weißer Eimer, oben dieselben Popcorns, die beim Neuladen rausfliegen.
   Als <symbol>, damit die Farben der Tab-Leiste (alles rot, wenn aktiv) nicht hineinregieren. */
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute;top:0;left:0" aria-hidden="true"><defs>
  <clipPath id="nbC"><path d="M4.3 10.6h15.4l-1.75 11.2a1.4 1.4 0 0 1-1.4 1.2H7.45a1.4 1.4 0 0 1-1.4-1.2z"/></clipPath>
  <linearGradient id="nbS"><stop offset="0" stop-color="#5a0a06" stop-opacity=".45"/><stop offset=".28" stop-color="#fff" stop-opacity=".16"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#5a0a06" stop-opacity=".5"/></linearGradient>
  <linearGradient id="nbT" x2="0" y2="1"><stop offset="0" stop-color="#4a0805" stop-opacity=".5"/><stop offset="1" stop-color="#4a0805" stop-opacity="0"/></linearGradient>
  <symbol id="navpop" viewBox="0 0 24 24"><g stroke="none">
    ${[[8.4,5.2,.3,3,20],[15.4,5,.3,1,-30],[12,3.6,.32,0,0],[5.9,8.6,.3,4,40],[18.1,8.6,.3,2,-15],[10.1,8,.33,5,70],[14.2,8.1,.33,3,-50]].map(([x, y, k, v, r]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">${popG(v)}</g>`).join('')}
    <g clip-path="url(#nbC)"><path fill="#ff4b3e" d="M4 10h16v13H4z"/>
      <path fill="#fff4e2" d="M6.5 10.6h2.2l.75 12.4H7.9zM10.9 10.6h2.2l-.3 12.4h-1.6zM15.3 10.6h2.2l-1.4 12.4h-1.55z"/>
      <path fill="url(#nbT)" d="M4 10.6h16v2.6H4z"/><path fill="url(#nbS)" d="M4 10h16v13H4z"/></g>
  </g></symbol></defs></svg>`);
$('#nav a[data-v="fuerdich"] .ti').outerHTML = '<svg class="ti pcorn" viewBox="0 0 24 24"><use href="#navpop"/></svg>';
/* Popcorn-Explosion aus dem Eimer bei „Für dich“ */
function popBurst(a){
  const ic = a.querySelector('svg') || a, r = ic.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height * .35;
  ic.animate([{transform:'scale(1)'}, {transform:'scale(1.14) rotate(-4deg)', offset:.3}, {transform:'scale(.96)', offset:.6}, {transform:'scale(1)'}], {duration:420, easing:'ease-out'});
  // Flugbahnen vorher ausrechnen (Start nach oben, Schwerkraft zieht sie wieder runter) und als fertige Animation abgeben:
  // Die läuft in der Grafikkarte und hakt nicht, während die App die neuen Filme zusammenstellt
  const n = 7, G = 2600, DT = 1 / 60;
  for (let i = 0; i < n; i++){
    const el = document.createElement('div'); el.className = 'popk'; el.innerHTML = popSVG(i);
    const sz = 11 + Math.random() * 6; el.style.width = el.style.height = sz + 'px';
    el.style.left = (cx - sz / 2) + 'px'; el.style.top = (cy - sz / 2) + 'px';
    const spread = (i - (n - 1) / 2) / ((n - 1) / 2), vr = (Math.random() * 2 - 1) * 720, K = [];            // spread: -1 … 1
    let x = 0, y = 0, vx = spread * 150 + (Math.random() * 60 - 30), vy = -(430 + Math.random() * 260), r = Math.random() * 360, sc = .35, fade = 1;
    while (fade > 0 && K.length < 90){
      K.push({transform:`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(1)}deg) scale(${sc.toFixed(2)})`, opacity:fade});
      vy += G * DT; x += vx * DT; y += vy * DT; r += vr * DT; sc = Math.min(1, sc + DT * 9); fade = y > 40 ? Math.max(0, 1 - (y - 40) / 60) : 1;
    }
    K.push({...K[K.length - 1], opacity:0});
    document.body.appendChild(el);
    el.animate(K, {duration:(K.length - 1) * DT * 1000, delay:i * 14, fill:'both'}).onfinish = () => el.remove();
  }
}
/* Neu laden: Der alte Film blendet aus, Lade-Kreis, der neue blendet ein, wenn alles da ist. Was die App danach noch im Hintergrund holt (after), erst wenn wieder Ruhe ist */
function reloadView(v, build, after){
  if (v.classList.contains('out')) return;
  const spin = v.querySelector('.rspin');
  v.classList.remove('in'); v.classList.add('out'); spin.classList.add('on');
  const t0 = Date.now();
  setTimeout(async () => {
    const its = (await build()) || [];
    // Cover der neuen Titel vorladen, damit nichts nachploppt (max. 1,2 s warten)
    // Cover UND Beschreibung/Anbieter vorladen, damit alles auf einmal erscheint (max. 1,5 s warten)
    await Promise.race([Promise.all([...its.map(it => poster(it).then(u => u && new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = u }))), ...its.map(it => details(it).catch(() => {}))]), new Promise(r => setTimeout(r, 1500))]);
    await new Promise(r => setTimeout(r, 30));      // die Karten haben die Details gerade eingesetzt
    v.querySelectorAll('img[data-up]').forEach(img => { const it = item(img.dataset.up), raw = it && posterKnown(it); if (isHQ(raw)){ img.removeAttribute('data-up'); const u = smallImg(raw, img.classList.contains('poster')); if (img.src !== u){ img.src = u; setBg(img, u, true) } } });
    v.querySelectorAll('[data-pid]').forEach(el => { const cls = el.dataset.cls || 'poster', it = item(el.dataset.pid), u = it && knownPoster(it, cls === 'poster'); if (u){ const img = new Image(); img.className = cls; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.draggable = false; img.src = u; el.replaceWith(img); setBg(img, u, true) } });
    await new Promise(r => setTimeout(r, Math.max(0, 450 - (Date.now() - t0))));
    await Promise.race([Promise.all([...v.querySelectorAll('.fyc .poster')].slice(0, 2).map(i => i.decode?.().catch(() => {}))), new Promise(r => setTimeout(r, 400))]);      // fertig entpackt → erscheint ohne Haken
    spin.classList.remove('on');
    v.classList.remove('out'); void v.offsetWidth; v.classList.add('in');
    setTimeout(() => { v.classList.remove('in'); after?.() }, 650);
  }, 260);
}
/* Tab-Leiste wie bei iOS („Liquid Glass“): Glas-Kapsel hinter dem aktiven Tab, bewegt sich mit Feder-Physik.
   Finger drauf → Kapsel wird zur Lupe und hebt sich an, folgt dem Finger, dehnt sich beim schnellen Ziehen,
   bleibt dabei immer in der Leiste. Loslassen → schnappt in den nächsten Tab. */
const nav = $('#nav'), pill = document.createElement('i');
pill.className = 'npill'; pill.innerHTML = '<b></b>'; nav.prepend(pill);
$$('#nav a').forEach(a => a.draggable = false);
nav.addEventListener('dragstart', e => e.preventDefault());
const navTabs = () => $$('#nav a[data-v]');
const pillBox = a => ({x: a.offsetLeft + 4, w: a.offsetWidth - 8});
const tabAt = x => navTabs().reduce((b, a) => { const d = Math.abs(a.offsetLeft + a.offsetWidth / 2 - x); return d < b.d ? {a, d} : b }, {a:null, d:Infinity}).a;
// Feder-Zustand: Position x, Breite w, Lupen-Größe s – jeweils mit Geschwindigkeit
const P = {x:0, vx:0, tx:0, w:0, vw:0, tw:0, s:1, vs:0, ts:1, run:false, init:false};
let navRaf = 0, navLast = 0;
function pillFrame(now){
  const dt = Math.min(.032, (now - navLast) / 1000 || .016); navLast = now;
  const spring = (k, c, v, x, t) => v + (-k * (x - t) - c * v) * dt;
  const [lo, hi] = pillBounds(), edge = P.tx <= lo || P.tx >= hi;
  P.vx = spring(P.drag ? 900 : 420, P.drag ? 60 : edge ? 41 : 30, P.vx, P.x, P.tx); P.x += P.vx * dt;   // zur Mitte leicht überschwingend wie bei Apple, zu den äußeren Tabs weich auslaufend
  if (P.x < lo){ P.x = lo; P.vx = Math.max(0, P.vx) } else if (P.x > hi){ P.x = hi; P.vx = Math.min(0, P.vx) }      // nie über die Enden der Leiste hinaus
  P.vw = spring(420, 34, P.vw, P.w, P.tw); P.w += P.vw * dt;
  P.vs = spring(520, 26, P.vs, P.s, P.ts); P.s += P.vs * dt;
  const st = Math.min(.16, Math.abs(P.vx) / 5000);               // Dehnung in Bewegungsrichtung
  pill.style.width = P.w.toFixed(1) + 'px';
  const sx = P.s * (1 + st), sy = Math.min(1.16, P.s * (1 - st * .45)), half = P.w * sx / 2;
  const mid = Math.max(lo + half, Math.min(hi + P.tw - half, P.x + P.w / 2));      // auch gedehnt oder vergrößert ganz in der Leiste bleiben
  pill.style.transform = `translate3d(${(mid - P.w / 2).toFixed(1)}px,0,0) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
  // Symbol unter der Lupe vergrößern
  const h = P.drag ? tabAt(P.x + P.w / 2) : null;
  navTabs().forEach(a => a.classList.toggle('hov', a === h));
  const still = Math.abs(P.vx) < 2 && Math.abs(P.x - P.tx) < .3 && Math.abs(P.vw) < 2 && Math.abs(P.w - P.tw) < .3 && Math.abs(P.vs) < .01 && Math.abs(P.s - P.ts) < .002;
  if (still && !P.drag){ P.x = P.tx; P.w = P.tw; P.s = P.ts; pill.style.width = P.w + 'px'; pill.style.transform = `translate3d(${P.x}px,0,0)`; navRaf = 0; return }
  navRaf = requestAnimationFrame(pillFrame);
}
const pillKick = () => { if (!navRaf){ navLast = performance.now(); navRaf = requestAnimationFrame(pillFrame) } };
function placePill(){
  const a = navTabs().find(x => x.dataset.v === navOf(cur)); if (!a || !a.offsetWidth) return;
  const b = pillBox(a); P.tx = b.x; P.tw = b.w; P.ts = 1;
  if (!P.init){ P.init = true; P.x = b.x; P.w = b.w; pill.classList.add('ready') }
  pillKick();
}
window.addEventListener('resize', () => { P.init = false; placePill() });
let navDrag = null, navNoClick = false;
const pillBounds = () => { const ts = navTabs(), f = pillBox(ts[0]), l = pillBox(ts[ts.length - 1]); return [f.x, l.x] };
function pillFollow(cx){
  const [lo, hi] = pillBounds(), w = P.tw;
  P.tx = Math.max(lo, Math.min(hi, cx - w / 2)); pillKick();
}
nav.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  const left = nav.getBoundingClientRect().left;
  navDrag = {id:e.pointerId, x0:e.clientX, left, on:false, last:e.clientX};
  // Lupe erst beim Ziehen – beim normalen Antippen läuft nur die Tab-Animation (sonst wirkt alles doppelt)
});
nav.addEventListener('pointermove', e => {
  const d = navDrag; if (!d || d.id !== e.pointerId) return;
  d.last = e.clientX;
  if (!d.on){
    if (Math.abs(e.clientX - d.x0) < 6) return;
    d.on = true; try{ nav.setPointerCapture(e.pointerId) }catch{}
    P.drag = true; P.ts = 1.16; nav.classList.add('press', 'dragging'); pill.classList.add('lens');
  }
  pillFollow(e.clientX - d.left);
});
const navEnd = e => {
  const d = navDrag; if (!d || d.id !== e.pointerId) return;
  navDrag = null; P.drag = false; P.ts = 1;
  nav.classList.remove('press', 'dragging'); pill.classList.remove('lens');
  navTabs().forEach(x => x.classList.remove('hov'));
  if (!d.on){ placePill(); return }                          // normales Antippen → der Klick macht den Rest
  navNoClick = true; setTimeout(() => navNoClick = false, 80);
  // Schwung mitnehmen: schnell geworfen → in Wurfrichtung weiter
  const a = tabAt(P.x + P.w / 2 + P.vx * .08);
  if (a && a.dataset.v !== cur){ buzz(); const b = pillBox(a); P.tx = b.x; P.tw = b.w; pillKick(); location.hash = a.dataset.v }
  else placePill();
};
nav.addEventListener('pointerup', navEnd); nav.addEventListener('pointercancel', navEnd);
nav.addEventListener('click', e => { if (navNoClick){ e.preventDefault(); e.stopImmediatePropagation() } }, true);
/* Aktiven Tab nochmal antippen = neu laden (wie bei TikTok/Instagram) */
$('#nav').addEventListener('click', e => {
  const a = e.target.closest('a[data-v]');
  if (a?.dataset.v === 'fuerdich' && a.dataset.v === cur) popBurst(a);
  if (!a || a.dataset.v !== cur || (allMode && cur === 'profil')) return;      // auf „Sammlung“ führt der Profil-Knopf zurück
  e.preventDefault();
  if (cur === 'fuerdich') reloadView($('#v-fuerdich'), () => { recs.slice(0, fyIdx + 2).forEach(r => fySeen.add(r.it.id)); renderFY(); return recs.slice(0, 2).map(r => r.it) }, tmdbRecs);
  if (cur === 'suche'){ $('#results').scrollTo({top:0, behavior:'smooth'}); $('#q').focus() }
  if (cur === 'profil') PROF.scrollTo({top:0, behavior:'smooth'});
});
/* Für dich am Computer: eine Karte pro Mausrad-Bewegung / Pfeiltaste, wie TikTok */
{
  const fy = $('#fy'); let acc = 0, last = 0, lastA = 0, goT = 0, lock = false;
  fy.addEventListener('wheel', e => {
    if (e.ctrlKey) return;
    const pl = e.target.closest('.fyc.desc .plot');
    if (pl && pl.scrollHeight > pl.clientHeight + 2) return;      // Text scrollen
    e.preventDefault();
    const now = e.timeStamp, dt = now - last, a = Math.abs(e.deltaY), go = () => { goT = now; acc = 0; fyGo(Math.sign(e.deltaY)) };
    last = now; if (!a) return;
    if (e.deltaMode || a % 100 === 0 || a % 120 === 0){ if (now - goT > 90) go(); return }      // Mausrad: jede Raste eine Karte, auch schnell hintereinander
    // Touchpad: ein Wisch = eine Karte, der Nachlauf zählt nicht; ein neuer Wisch wird sofort erkannt
    if (dt > 140 || (lock && a > lastA * 1.5 + 8 && now - goT > 160)){ lock = false; acc = 0 }
    lastA = a; if (lock) return;
    acc += e.deltaY; if (Math.abs(acc) > 36){ lock = true; go() }
  }, {passive:false});
  document.addEventListener('keydown', e => {
    if (cur !== 'fuerdich' || detIt || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' '){ e.preventDefault(); fyGo(1) }
    if (e.key === 'ArrowUp' || e.key === 'PageUp'){ e.preventDefault(); fyGo(-1) }
  });
}
/* Kino, Streaming und Trends ändern sich. Die App liegt auf dem Handy oft tagelang offen: Kommt man an einem neuen Tag oder nach 6 Stunden zurück, wird alles neu geprüft */
let seenAt = Date.now();
document.addEventListener('visibilitychange', () => {
  const now = Date.now(); if (document.hidden){ seenAt = now; return }
  if (now - seenAt < 6 * 36e5 && new Date(now).toDateString() === new Date(seenAt).toDateString()) return; seenAt = now;
  JWMEM.clear(); MIXMEM.clear(); wxDone.clear(); loadTrending(); loadFresh(); loadHype();
  if (!detIt && cur === 'fuerdich') $$('#fy .fyc').forEach(el => { const it = item(el.dataset.id); if (it) details(it).then(d => { if (el.isConnected){ setLogos(el.querySelector('.plogos'), d, it); fitTitle(el, d) } }).catch(() => {}) });
});
window.addEventListener('hashchange', route);
/* ---------- Rüberziehen ----------
   Filme | Serien | Suche | Profil (Zuletzt | Richtig gut | Watchlist) liegen nebeneinander. Die Seite hängt am Finger, man sieht beide gleichzeitig.
   Loslassen: über die Hälfte oder mit Schwung = rüber, sonst zurück. Auf „Sammlung“ zieht man genauso zurück ins Profil. */
let swiped = false;                                          // route() weiß: Die Seite steht schon fertig da
{
  const V = $('#views'); let g = null, noClick = false;
  const ICB = 'cubic-bezier(.22,.8,.28,1)', mix = (a, b, p) => a + (b - a) * p;
  const ghostAt = (html, cls, css) => { const e = document.createElement('div'); e.className = cls; e.style.cssText = css; e.innerHTML = html; return e };
  /* Wohin geht es von hier? dir 1 = nach rechts weiter, -1 = zurück */
  const aim = (dir, el) => {
    if (cur === 'fuerdich'){ if (dir > 0) return fyK === 'movie' ? feed('tv') : view('suche'); return fyK === 'tv' ? feed('movie') : {a:$('#fy')} }
    if (cur === 'suche') return view(dir > 0 ? 'profil' : 'fuerdich');
    if (cur !== 'profil') return null;
    if (allMode) return dir < 0 ? back() : {a:PROF};
    const i = PTABS.indexOf(profTab);
    if (!el.closest('.pbody')) return dir < 0 ? view('suche') : null;
    return dir > 0 ? (i < 2 ? tab(i + 1) : {a:$('#list')}) : i ? tab(i - 1) : view('suche');
  };
  const view = v => {
    const a = $('#v-' + cur), b = $('#v-' + v), tabs = navTabs(), A = pillBox(tabs.find(x => x.dataset.v === cur)), B = pillBox(tabs.find(x => x.dataset.v === v));
    b.classList.add('vnext');
    if (v === 'suche'){ sOpen = false; searchMode() }
    if (v === 'profil'){
      const old = allMode || listK || listSort || listG.size || $('#lq').value || listTab !== listBase() || profSig !== profNow() || !$('#list').children.length;
      if (allMode) setAll(false); else if (old) listReset(); listTools(false); if (old) renderProfile(); PROF.scrollTop = 0; fanDeal();
    }
    return {a, b, at:p => { P.tx = mix(A.x, B.x, p); P.tw = mix(A.w, B.w, p); pillKick() }, aim:on => $$('#nav a').forEach(x => x.classList.toggle('on', x.dataset.v === (on ? v : cur))),
      ok(){ window.history.pushState(null, '', '#' + v); swiped = true; try{ route() }finally{ swiped = false } }, end(){ b.classList.remove('vnext'); placePill() }};
  };
  const feed = k => {
    const a = $('#fy'), o = fyPeek(k), i = o?.idx || 0, r = o?.recs?.[i], b = ghostAt(r ? fyCard(r, i) : '', 'fy', 'position:absolute;inset:0'), bar = $('#fytabs i'), T = x => $(`#fytabs button[data-k=${x}]`), box = t => [t.offsetLeft + t.offsetWidth * .31, t.offsetWidth * .38], A = box(T(fyK)), B = box(T(k));
    a.after(b); const c = b.firstElementChild; if (c){ c.style.transform = 'none'; fyMount(c) }
    return {a, b, at:(p, ms) => { bar.style.transition = ms ? `transform ${ms}ms ${ICB},width ${ms}ms ${ICB}` : 'none'; bar.style.transform = `translateX(${mix(A[0], B[0], p)}px)`; bar.style.width = mix(A[1], B[1], p) + 'px' }, aim:on => $$('#fytabs button').forEach(x => x.classList.toggle('on', x.dataset.k === (on ? k : fyK))),
      ok(){ fySwitch(k, c || undefined) }, end(){ b.remove(); bar.style.transition = ''; fyTabs() }};
  };
  /* Reiter im Profil. Nur „Zuletzt“ hat kein Suchfeld: Dann fährt es mit der Liste rein oder raus, zu der es gehört */
  const tab = i => {
    const t = PTABS[i], i0 = PTABS.indexOf(profTab), a = $('#list'), bar = $('#ptabs i'), add = $('#addseen'), exp = LHEAD.classList.contains('exp'), rc0 = i0 === 0, rc1 = i === 0;
    const top = $('#v-profil .hero').offsetHeight - (parseFloat(getComputedStyle(LHEAD).top) || 0), s0 = PROF.scrollTop, shift = s0 - Math.min(s0, top), s1 = s0 - shift;
    const w = ghostAt('', '', 'position:relative;height:0'), b = ghostAt(tabHTML(t), 'grid', 'position:absolute;left:0;right:0;align-content:start'); let sb = null, dh = 0;
    if (rc0 !== rc1){
      LHEAD.classList.remove('rc'); if (rc0) LHEAD.classList.remove('exp');
      const h = LHEAD.offsetHeight, y = LHEAD.querySelector('.lsr').offsetTop, full = a.offsetTop, q = $('#lq').value;
      sb = LHEAD.cloneNode(true); sb.querySelectorAll('.allhd,.ptabs').forEach(x => x.remove()); sb.querySelector('#lq').value = rc0 ? '' : q;
      LHEAD.classList.add('rc'); dh = full - a.offsetTop;      // so viel höher ist der Kopf mit Suchfeld
      sb.style.cssText = `position:absolute;z-index:2;left:0;right:0;top:${dh - h + y + shift}px;height:${h - y}px`;
      if (!rc0) w.style.height = dh + 'px';
    }
    b.style.top = (rc0 ? dh : 0) + shift + 'px';
    w.append(b); if (sb) w.append(sb); a.before(w); PROF.scrollTop = s0; fillPosters(b);
    if (sb){ add.hidden = false; add.style.opacity = rc0 ? 1 : 0 }
    return {a, b, plus:sb && [sb, rc0 ? 'b' : 'a'], at:(p, ms) => {
        bar.style.transition = ms ? `left ${ms}ms ${ICB}` : 'none'; bar.style.left = (mix(i0, i, p) + .5) * 100 / 3 + '%';
        if (sb){ add.style.transition = ms ? `opacity ${ms}ms` : 'none'; add.style.opacity = rc1 ? p : 1 - p }
      }, aim:on => $$('#ptabs button').forEach(x => x.classList.toggle('on', x.dataset.t === (on ? t : profTab))),
      ok(){
        profTab = t; listReset(); listTools(false); renderList([...b.childNodes]); w.style.height = 0;
        $('.pbody').style.minHeight = s1 ? s1 + PROF.clientHeight - $('#v-profil .hero').offsetHeight + 'px' : ''; PROF.scrollTop = s1;      // kurze Liste: die Seite rutscht trotzdem nicht weg
      }, end(yes){
        w.remove(); bar.style.left = ''; void bar.offsetWidth; bar.style.transition = add.style.transition = add.style.opacity = '';
        if (!yes){ LHEAD.classList.toggle('rc', rc0); LHEAD.classList.toggle('exp', exp); renderAllGo() }
        PROF.scrollTop = yes ? s1 : s0;
      }};
  };
  const back = () => {                                       // Sammlung → Profil: Das Profil liegt darunter und kommt mit
    const t = tabWas, b = PROF.cloneNode(true), L = b.querySelector('#list'); b.classList.remove('all', 'stuck'); b.querySelector('.lhead').classList.toggle('rc', t === 'recent'); b.querySelector('.lhead').classList.remove('exp');
    b.querySelector('#ptabs').dataset.i = PTABS.indexOf(t); b.querySelectorAll('#ptabs button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
    L.innerHTML = tabHTML(t); b.classList.add('pclone'); PROF.after(b); PROF.classList.add('pover'); fillPosters(L); b.scrollTop = topWas;
    return {a:PROF, b, by:.3, ok(){ const y = topWas; setAll(false); window.history.replaceState(null, '', '#profil'); renderList([...L.childNodes]); PROF.scrollTop = y; for (const x of [$('#allgo'), $('#addseen')]) x.animate([{opacity:0}, {opacity:1}], {duration:220, easing:'ease-out'}) }, end(){ b.remove(); PROF.classList.remove('pover') }};
  };
  const put = (G, x, ms) => {
    const t = ms ? `transform ${ms}ms ${ICB}` : 'none', {a, b, by = 1, plus} = G.m;
    a.style.transition = t; a.style.transform = `translate3d(${x}px,0,0)`;
    if (b){ b.style.transition = t; b.style.transform = `translate3d(${(x + G.dir * G.w) * by}px,0,0)`; G.m.at?.(Math.min(1, Math.abs(x) / G.w), ms) }
    if (plus){ plus[0].style.transition = t; plus[0].style.transform = (plus[1] === 'a' ? a : b).style.transform }      // Suchfeld hängt an seiner Liste
  };
  const fin = () => {                                        // angekommen: erst die neue Seite übernehmen, dann die Hilfen weg – alles im selben Bild
    const G = g; if (!G?.go) return; clearTimeout(G.t); g = null; const {a, b} = G.m;
    if (G.yes) G.m.ok();
    for (const e of [a, b]) if (e) e.style.transition = e.style.transform = e.style.willChange = '';
    G.m.end?.(G.yes);
  };
  /* Selbst seitlich scrollbar (Genre-Zeile …) oder eigene Wischgeste → da nicht */
  const own = el => { for (let e = el; e && e !== V; e = e.parentElement) if (e.matches('.favs,.edit,input:focus,.rtop') || (e.scrollWidth > e.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(e).overflowX) && !/hidden|clip/.test(getComputedStyle(e).overflowX) && e !== PROF && !e.matches('.results,.prof'))) return true };
  V.addEventListener('pointerdown', e => {
    if (e.button > 0 || !e.isPrimary) return; fin();         // läuft noch eine Bewegung → sofort fertig
    g = cur === 'entdecken' || detIt || MENU || own(e.target) ? null : {id:e.pointerId, x0:e.clientX, y0:e.clientY, el:e.target, h:[]};
  });
  V.addEventListener('pointermove', e => {
    if (!g || g.go || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.m){
      if (MENU) return g = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) return g = null;
      g.dir = dx < 0 ? 1 : -1; g.w = V.clientWidth; const m = aim(g.dir, g.el); if (!m) return g = null;
      fyAside?.(); document.activeElement?.matches?.('input') && document.activeElement.blur(); getSelection()?.removeAllRanges();
      g.m = m; g.x1 = e.clientX; for (const x of [m.a, m.b]) if (x) x.style.willChange = 'transform'; try{ V.setPointerCapture(g.id) }catch{}
    }
    let x = e.clientX - g.x1; x = g.dir > 0 ? Math.min(0, Math.max(-g.w, x)) : Math.max(0, Math.min(g.w, x)); if (!g.m.b) x *= .28;      // nichts mehr da → Gummiband
    g.x = x; g.h.push([e.timeStamp, e.clientX]); while (g.h.length > 2 && e.timeStamp - g.h[0][0] > 90) g.h.shift();
    put(g, x);
  });
  const up = e => {
    if (!g || g.go || g.id !== e.pointerId) return; if (!g.m) return g = null;
    noClick = true; setTimeout(() => noClick = false, 80);
    const [t0, x0] = g.h[0], v = e.type === 'pointerup' && e.timeStamp - g.h.at(-1)[0] < 90 ? (e.clientX - x0) / Math.max(8, e.timeStamp - t0) * -g.dir : 0, far = Math.abs(g.x || 0);      // v > 0 = in Richtung der neuen Seite
    g.yes = !!g.m.b && e.type === 'pointerup' && (v > .25 ? far > 16 : v > -.25 && far > g.w * .5); g.go = true;
    const way = g.yes ? g.w - far : far, ms = Math.round(Math.max(160, Math.min(320, Math.abs(v) > .25 ? way / Math.abs(v) * 1.5 : 300)));
    if (g.yes){ buzz(6); g.m.aim?.(true) }
    put(g, g.yes ? -g.dir * g.w : 0, ms); g.t = setTimeout(fin, ms + 20);
  };
  V.addEventListener('pointerup', up); V.addEventListener('pointercancel', up);
  V.addEventListener('click', e => { if (noClick){ e.stopPropagation(); e.preventDefault() } }, true);
  V.addEventListener('dragstart', e => e.preventDefault());
  // iPhone: ganz am linken Rand käme sonst die Zurück-Geste von Safari dazwischen
  if ('GestureEvent' in window) V.addEventListener('touchstart', e => { if (cur !== 'entdecken' && e.touches.length === 1 && e.touches[0].clientX - V.getBoundingClientRect().left < 16 && !e.target.closest('button,a,input')) e.preventDefault() }, {passive:false});
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && AUTH) syncFromCloud(); if (document.hidden && AUTH){ clearTimeout(clT); cloudPushNow().catch(() => {}) } });

/* ---------- Benutzernamen: eindeutig, Anmeldung auch ohne E-Mail (Datenbank-Teil: supabase/usernames.sql) ---------- */
const UN_RE = /^[a-z0-9_.]{3,20}$/, UN_HINT = '3–20 Zeichen: kleine Buchstaben, Zahlen, Punkt oder Unterstrich.';
const unNorm = v => String(v || '').trim().toLowerCase().replace(/^@/, '');
let UN_OK = null;            // null = noch nicht geprüft, false = in Supabase noch nicht eingerichtet
async function sbRpc(fn, body, tok){
  const r = await fetch(`${SB.url}/rest/v1/rpc/${fn}`, {method:'POST', headers:{apikey:SB.key, 'Content-Type':'application/json', ...(tok ? {Authorization:'Bearer ' + tok} : {})}, body:JSON.stringify(body)});
  const j = await r.json().catch(() => null);
  if (r.status === 404 || /PGRST202/.test(j?.code || '')){ UN_OK = false; throw new Error('Benutzernamen sind noch nicht eingerichtet – melde dich mit deiner E-Mail an.') }
  if (!r.ok){ const m = j?.message || ('Fehler ' + r.status);
    throw new Error(/username_taken/.test(m) ? 'Der Benutzername ist leider schon vergeben.' : /invalid_username/.test(m) ? UN_HINT : /too_many/.test(m) ? 'Zu viele falsche Versuche – warte 15 Minuten.' : m) }
  UN_OK = true;
  return j;
}
const unProbe = () => UN_OK !== null || !CLOUD ? Promise.resolve() : sbRpc('username_free', {u:'probe_x'}).catch(() => {});
/* Live-Prüfung beim Tippen: frei / vergeben */
function unLive(input, out, mine){
  let t = 0, tok = 0;
  input.addEventListener('input', () => {
    clearTimeout(t); const v = unNorm(input.value), my = ++tok;
    if (input.value !== v && /[A-Z]/.test(input.value)) input.value = v;
    out.className = ''; out.textContent = '';
    if (!v || v === mine()) return;
    if (!UN_RE.test(v)){ out.className = 'bad'; out.textContent = v.length < 3 ? '' : '✕'; out.title = UN_HINT; return }
    t = setTimeout(() => sbRpc('username_free', {u:v}).then(f => { if (my === tok){ out.className = f ? 'good' : 'bad'; out.textContent = f ? '✓' : 'vergeben' } }).catch(() => {}), 350);
  });
}
unLive($('#auser'), $('#aust'), () => '');
unLive($('#unin'), $('#unst'), () => AUTH?.un || '');
async function loadUn(){
  if (!CLOUD || !AUTH) return;
  try{ const t = await authToken(); if (!t) return; const u = await sbRpc('my_username', {}, t); AUTH.un = u || ''; store.set('fs_auth', AUTH); idb.set('auth', AUTH) }catch{}
  renderAcct();
}
function renderUn(){
  const b = $('#puname'), un = AUTH?.un;
  b.hidden = !AUTH || UN_OK === false || un === undefined;
  b.classList.toggle('add', !un);
  b.textContent = un ? '@' + un : '+ Benutzername festlegen';
}
$('#puname').onclick = () => { if (AUTH?.un) return; $('#setbtn').click(); setTimeout(() => $('#unin').focus(), 300) };
$('#unsave').onclick = async () => {
  const v = unNorm($('#unin').value), msg = (m, ok) => { $('#unmsg').textContent = m; $('#unmsg').className = 'hint' + (ok ? ' ok' : ' err') };
  if (!UN_RE.test(v)) return msg(UN_HINT);
  if (v === AUTH?.un) return msg('Das ist schon dein Benutzername.', true);
  const btn = $('#unsave'); btn.disabled = true;
  try{ const t = await authToken(); if (!t) throw new Error('Bitte melde dich neu an.');
    await sbRpc('set_username', {u:v}, t); AUTH.un = v; store.set('fs_auth', AUTH); idb.set('auth', AUTH);
    msg('Gespeichert ✓ Ab jetzt kannst du dich auch mit @' + v + ' anmelden.', true); $('#unst').textContent = ''; renderAcct() }
  catch(err){ msg(err.message) }
  finally{ btn.disabled = false }
};

/* ---------- Login-Seite ---------- */
let authMode = 'in';
const needAuth = () => !AUTH && (CLOUD || !S.authSkip);
function showAuth(){
  const a = $('#auth'); a.hidden = false; a.classList.remove('gone');
  $('#authskip').hidden = CLOUD; $('#anote').hidden = CLOUD;
  if (!$('#aname').value) $('#aname').value = S.profile.name || '';
  setAuthMode(authMode);
  if (pendMail()) showCode();                                   // App zwischendurch zu (Mail gelesen) → direkt wieder zum Code
  unProbe().then(() => setAuthMode(authMode, true));
}
function hideAuth(){ const a = $('#auth'); a.classList.add('gone'); setTimeout(() => { a.hidden = true; a.classList.remove('gone') }, 320) }
function setAuthMode(m, keepMsg){
  authMode = m;
  const un = UN_OK !== false, up = m === 'up';
  $('#auw').hidden = !up || !un;
  const mail = $('#amail');
  mail.placeholder = up || !un ? 'E-Mail' : 'E-Mail oder Benutzername';
  mail.type = up ? 'email' : 'text'; mail.inputMode = up ? 'email' : 'text'; mail.autocomplete = up ? 'email' : 'username';
  if (keepMsg) return;
  document.querySelectorAll('#aseg button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('#aname').hidden = m !== 'up';
  $('#atitle').textContent = m === 'up' ? 'Konto erstellen' : 'Willkommen zurück';
  $('#ago').textContent = m === 'up' ? 'Registrieren' : 'Anmelden';
  $('#apw').autocomplete = m === 'up' ? 'new-password' : 'current-password';
  $('#aforgot').hidden = m === 'up';
  $('#aerr').textContent = ''; $('#aerr').className = 'aerr';
}
$('#aseg').onclick = e => { const b = e.target.closest('button'); if (b) setAuthMode(b.dataset.m) };
const authMsg = (t, ok) => { $('#aerr').textContent = t; $('#aerr').className = 'aerr' + (ok ? ' ok' : '') };
$('#aform').onsubmit = async e => {
  e.preventDefault();
  if (!CLOUD) return authMsg('Die Anmeldung ist noch nicht eingerichtet – tippe unten auf „Erstmal ohne Konto weiter“.');
  let email = $('#amail').value.trim();
  const pw = $('#apw').value, name = $('#aname').value.trim(), uname = unNorm($('#auser').value);
  const btn = $('#ago'); btn.disabled = true; btn.classList.add('busy'); authMsg('');
  try{
    if (authMode === 'up'){
      if (UN_OK !== false){
        if (!uname) throw new Error('Such dir einen Benutzernamen aus.');
        if (!UN_RE.test(uname)) throw new Error('Benutzername: ' + UN_HINT);
        if (!await sbRpc('username_free', {u:uname}).catch(e => { if (UN_OK === false) return true; throw e })) throw new Error('Der Benutzername ist leider schon vergeben.');
      }
      const j = await sbAuth('signup?redirect_to=' + encodeURIComponent(location.origin + location.pathname), {email, password:pw, data:UN_OK === false ? {name} : {name, username:uname}});
      if (name) { S.profile.name = name; touchP('name'); save() }
      if (!j.access_token){
        // Supabase verrät bei schon bestätigten Adressen nichts, liefert dann aber keine "identities"
        const u = j.user || j;
        if (Array.isArray(u.identities) && !u.identities.length) throw new Error('Mit dieser E-Mail gibt es schon ein Konto – melde dich an.');
        if (!MAIL_CODE){ setAuthMode('in'); $('#amail').value = email; authMsg('Fast fertig! Wir haben dir eine E-Mail geschickt – bestätige sie und melde dich dann hier an.', true); return }
        $('#apw').value = ''; setPend(email); showCode(); codeWait(); return;
      }
      setSession(j);
    } else {
      // ohne @ = Benutzername → passende E-Mail holen (nur bei richtigem Passwort)
      if (email && !email.includes('@')){
        const em = await sbRpc('login_email', {u:unNorm(email), pw});
        if (!em) throw new Error('Benutzername oder Passwort stimmt nicht.');
        email = em;
      }
      try{ setSession(await sbAuth('token?grant_type=password', {email, password:pw})) }
      catch(err){
        if (!MAIL_CODE || !/bestätige zuerst/.test(err.message)) throw err;
        $('#apw').value = ''; setPend(email); showCode(); await sendCode(); return;      // Konto da, aber nie bestätigt → neuen Code schicken
      }
    }
    await enterApp();
  }catch(err){ authMsg(err.message) }
  finally{ btn.disabled = false; btn.classList.remove('busy') }
};
async function enterApp(){
  setPend(null); $('#apw').value = '';
  hideAuth(); renderAcct(); loadUn();
  await syncFromCloud(); phSync();
  if (Object.keys(S.r).length && !S.intro){ S.intro = true; save() }   // bestehendes Konto: kein Tutorial mehr
  if (!S.intro) showIntro();
}
/* ---- Code aus der E-Mail (Registrierung bestätigen) ---- */
function pendMail(){ const p = store.get('fs_pend', null); return p && Date.now() - p.at < 36e5 ? p.email : '' }      // der Code gilt eine Stunde
function setPend(email){ if (email) store.set('fs_pend', {email, at:Date.now()}); else try{ localStorage.removeItem('fs_pend') }catch{} }
const codeMsg = (t, ok) => { $('#acerr').textContent = t; $('#acerr').className = 'aerr' + (ok ? ' ok' : '') };
function codeView(on){ $('#acform').hidden = !on; $('#aform').hidden = on; $('#aseg').hidden = on; $('#aforgot').hidden = on || authMode === 'up' }
function showCode(){
  codeView(true); codeMsg(''); codeSet('');
  $('#atitle').textContent = 'Code eingeben';
  $('#asub').textContent = 'Wir haben dir einen 6-stelligen Code an ' + pendMail() + ' geschickt. Schau auch im Spam-Ordner nach.';
  $('#acode').focus();
}
let codeT = 0;
function codeWait(){                                             // Supabase erlaubt nur eine Mail pro Minute
  const b = $('#acnew'), end = Date.now() + 60e3;
  clearInterval(codeT); b.disabled = true;
  const tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (s > 0) b.textContent = 'Neuer Code in ' + s + ' s'; else { clearInterval(codeT); b.disabled = false; b.textContent = 'Neuen Code senden' } };
  tick(); codeT = setInterval(tick, 500);
}
async function sendCode(){
  const email = pendMail(); if (!email) return leaveCode();
  $('#acnew').disabled = true;
  try{ await sbAuth('resend', {type:'signup', email}); setPend(email); codeMsg('Ein neuer Code ist unterwegs.', true); codeWait() }
  catch(err){ codeMsg(err.message); $('#acnew').disabled = false }
}
function leaveCode(){
  setPend(null); codeView(false); $('#asub').textContent = 'Mit Konto sind deine Filme sicher gespeichert – auf jedem Gerät.';
  setAuthMode(authMode);
}
let codeBusy = false;
$('#acform').onsubmit = async e => {
  e.preventDefault(); if (codeBusy) return;
  const email = pendMail(), token = $('#acode').value, box = $('#acbox');
  if (!email){ leaveCode(); return authMsg('Der Code ist abgelaufen – melde dich an, dann kommt ein neuer.') }
  if (token.length < 6) return codeMsg('Gib alle 6 Zahlen ein.');
  codeBusy = true; box.classList.add('busy'); codeMsg('');
  try{
    setSession(await sbAuth('verify', {type:'email', email, token}));
    box.classList.add('good');
    await enterApp();
    codeView(false);
  }catch(err){
    codeMsg(err.message);
    if (/Code stimmt nicht/.test(err.message)) codeSet('');      // falsch → Felder leeren, gleich nochmal tippen
    box.classList.remove('bad'); void box.offsetWidth; box.classList.add('bad'); $('#acode').focus();
  }
  finally{ codeBusy = false; box.classList.remove('busy', 'good') }
};
/* Sechs Felder, darüber liegt ein unsichtbares Eingabefeld – so klappen Einfügen und der Vorschlag der Handy-Tastatur.
   Sind alle sechs Zahlen da, wird sofort geprüft */
function codeSet(v){
  $('#acode').value = v;
  $$('#acbox i').forEach((b, i) => { b.textContent = v[i] || ''; b.classList.toggle('on', i === Math.min(v.length, 5)) });
}
$('#acode').oninput = () => {
  if (codeBusy) return;
  const v = $('#acode').value.replace(/\D/g, '').slice(0, 6);
  codeSet(v); if (v) codeMsg('');
  if (v.length === 6) $('#acform').requestSubmit();
};
/* Schreibmarke bleibt immer hinten, damit nichts mittendrin landet */
$('#acode').onfocus = $('#acode').onclick = () => { const i = $('#acode'); i.setSelectionRange(i.value.length, i.value.length) };
$('#acnew').onclick = sendCode;
$('#acback').onclick = leaveCode;
$('#aforgot').onclick = async () => {
  const email = $('#amail').value.trim();
  if (!email || !email.includes('@')) return authMsg('Gib oben deine E-Mail ein (nicht den Benutzernamen), dann schicken wir dir einen Link.');
  if (!CLOUD) return authMsg('Die Anmeldung ist noch nicht eingerichtet.');
  try{ await sbAuth('recover', {email}); authMsg('Link zum Zurücksetzen ist unterwegs – schau in dein Postfach.', true) }catch(err){ authMsg(err.message) }
};
$('#authskip').onclick = () => { S.authSkip = true; save(); hideAuth() };
function renderAcct(){
  const on = !!AUTH;
  $('#acctl').textContent = on ? 'Angemeldet als ' + (AUTH.email || '') + ' · deine Filme sind in der Cloud gesichert.' : (CLOUD ? 'Nicht angemeldet – deine Filme sind nur auf diesem Gerät.' : 'Konten sind noch nicht eingerichtet. Deine Filme sind auf diesem Gerät gespeichert.');
  $('#alogout').hidden = !on; $('#alogin').hidden = on;
  $('#unrow').hidden = !on || UN_OK === false;
  if (on && document.activeElement !== $('#unin')) $('#unin').value = AUTH.un || '';
  renderUn();
}
$('#alogin').onclick = () => { closeSheet(); authMode = 'in'; showAuth() };
$('#alogout').onclick = async () => {
  await cloudPushNow().catch(() => {});
  try{ if (AUTH) await sbAuth('logout', {}, AUTH.at) }catch{}
  QH = []; store.set('fs_qh', QH);
  AUTH = null; store.set('fs_auth', null); idb.set('auth', null); delete S.syncAt; S.authSkip = false; store.set('fs_state', S);
  closeSheet(); renderAcct(); showAuth();
};
renderAcct();

/* Start: wer angemeldet ist, bleibt angemeldet. Login nur ohne Konto, Tutorial nur bei ganz neuen Nutzern. */
function showIntro(){
  if (!$('#iname').value) $('#iname').value = S.profile.name || '';
  $('#intro').hidden = false;
  $('#istart').onclick = () => {
    S.intro = true; S.profile.name = $('#iname').value.trim() || S.profile.name; touchP('name'); save();
    $('#intro').hidden = true; updateCount(); renderProfile();
    if (Object.values(S.r).filter(r => WATCH(r.s)).length < UNLOCK) location.hash = '#entdecken';      // neu hier → erst ein paar Filme bewerten
    if (needAuth()) showAuth();
  };
}
/* iPhone: Das Intro läuft auf derselben Seite wie die App. Nachladen und Abgleichen fängt deshalb erst an, wenn es weg ist */
const boot = window.fsCalm ? Promise.race([window.fsGone, new Promise(r => setTimeout(r, 7000))]) : Promise.resolve();
const startReady = Promise.all([Promise.race([bkReady, new Promise(r => setTimeout(r, 1500))]), authFromLink.catch(() => {}), Promise.race([idbRestore, new Promise(r => setTimeout(r, 1500))])]);
startReady.then(() => {
  window.fsStarted = true;
  renderAcct(); updateCount();
  if (idbRestore.n){ resetFr(); dirty = true; fyPurge(); route() }   // zurückgeholte Bewertungen sofort berücksichtigen
  if (sessionStorage.getItem('fs_confirmed')){ sessionStorage.removeItem('fs_confirmed'); }
  if (AUTH || Object.keys(S.r).length) S.intro = true;
  if (needAuth()) showAuth();
  else if (!S.intro) showIntro();
  if (AUTH) boot.then(() => { syncFromCloud(); loadUn() });
});
/* Als App installierbar (Startbildschirm), offline-fähig */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
loadPool();
Promise.race([Promise.all([tmReady, pplLoaded]), new Promise(r => setTimeout(r, 350))]).then(route).then(() => {
  // erste Ansicht steht (mit Cover, höchstens kurz warten) → die Start-Animation darf in die App hineinfliegen
  const img = $('.view.on .poster');
  Promise.race([img?.decode ? img.decode().catch(() => {}) : null, new Promise(r => setTimeout(r, window.fsCalm ? 0 : 150))]).then(() => window.fsShown?.());      // lädt das Poster länger: egal, der Zoom dauert knapp eine Sekunde, bis man es sieht
});
boot.then(() => {
  loadTrending(); loadFresh(); loadHype();
  setTimeout(() => whenCalm('nos', () => loadTmdbNos().catch(() => {})), 4000);
  setTimeout(() => whenCalm('ppl', () => loadPeople().catch(() => {})), 2500);
});
/* Liste, Likes & Lieblingsfilme im Hintergrund vorladen → beim Öffnen des Profils sind die Cover sofort da */
boot.then(() => setTimeout(() => {
  const L = listIds('all', ''), lk = likedIds(), fv = [...(S.profile.favs || []), ...(S.profile.favS || [])].map(item);
  if (fv.length) new Image().src = 'icons/gold.webp';      // Goldgrund für die Lieblingsfilme (17 KB), damit er beim Antippen da ist
  warmPosters([...fv, ...L.slice(0, 24), ...lk.slice(0, 12)], false);
  warmPosters([...L.slice(24, 300), ...lk.slice(12, 100)], false, false);     // nur die Adressen, Bilder erst beim Hinschauen
}, 1200));
}
