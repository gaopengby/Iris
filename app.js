import { parsePhoto, addEntry, consolidate, findDrugs, strengthsOf, FIELDS, setOfficial, setExtra, oddStrength, fill, unfill, need, weeklyish, again, suspects, sameName } from './parser.js'; import { daily } from './dosing.js'; import { mountForm, progress, touched, carry, numOf } from './form-ui.js'; import { signUI, signMeta } from './sign-ui.js';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }; let nosave = false; const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { nosave = true; } };
const today = () => new Date().toLocaleDateString('sv'), fresh = () => ({ items: [], n: 0, ph: 0, stat: [], fix: [], date: '', rev: 0, sentRev: 0, sent: '', how: '', info: {}, form: { s: {} } });
// 每位病人各有一批照片和药品，互不相干。S 和 shots 始终指向当前病人
let people = get('iris.pts1', {}), cur = ''; const BT = {}, SH = {}, bt = n => BT[n] ||= { ...fresh(), ...get('iris.b.' + n, {}) }, sh = n => SH[n] ||= new Map();
let S = fresh(), shots = new Map(), lib = get('iris.lib1', {}), pend = get('iris.pend1', {}), open = 0, view = 0, ready = false, busy = false; const queue = []; let rx = get('iris.rx1', { v: '', d: {} }); setOfficial(rx.d); setExtra(rx);
const LBL = { name: '药名', strength: '规格（选填）', form: '剂型', dose: '每次用量', frequency: '频次', route: '途径', prn: '需要时服用的原因（选填）', pharmacy: '药房（选填）', phone: '药房电话（选填）' };
const nice = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Hcl|Er|Xl|Xr|Sr|Dr|Ec|Hbr|Cr|Odt|Ir|Ds|La|Cd|Hct)\b/g, c => c.toUpperCase());
const key = s => String(s || '').toUpperCase().replace(/[^A-Z0-9\u4e00-\u9fff]+/g, ' ').trim(), store = n => put('iris.b.' + n, bt(n)), keep = () => { put('iris.lib1', lib); put('iris.pend1', pend); }, save = (n = cur) => { if (n) { bt(n).rev++; store(n); if (n === cur) status(); } keep(); }, uid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
// 随时记下还没告诉电脑的药；电脑确认收到后清空
const tellPc = it => { it.uid ||= uid(); if (key(it.name)) pend[it.uid] = { uid: it.uid, name: it.name, strength: it.strength, form: it.form, trusted: !!lib[it.lib]?.trusted, alias: it.edited.name && it.raw && it.raw !== key(it.name) && it.raw.length > 3 ? [it.raw] : [] }; else delete pend[it.uid]; };

// ---- 药库：每瓶药只算一次；改名后旧的错名自动去掉 ----
const blank = n => ({ name: n, count: 0, strengths: [], forms: [], aliases: [], trusted: false });
function sync(it) {
  const k = key(it.name); if (it.lib && it.lib !== k) { const o = lib[it.lib]; if (o && --o.count <= 0 && !o.trusted) delete lib[it.lib]; it.lib = ''; } if (!k) return tellPc(it);
  const d = Object.hasOwn(lib, k) ? lib[k] : lib[k] = blank(it.name); if (it.lib !== k) { d.count++; it.lib = k; } d.last = new Date().toLocaleDateString('sv');
  if (it.edited.name) { d.trusted = true; if (it.raw && it.raw !== k && it.raw.length > 3) { for (const x of Object.values(lib)) x.aliases = x.aliases.filter(a => a !== it.raw); d.aliases.push(it.raw); } } else if (['exact', 'alias', 'fixed'].includes(it.how)) d.trusted = true;
  for (const [f, g] of [['strength', 'strengths'], ['form', 'forms']]) if (it[f] && !d[g].some(x => key(x) === key(it[f]))) d[g].push(it[f]);
  tellPc(it);
}
// ---- 识别 ----
const VER = '第 29 版', ENG = 14; let W = null, main = null, eng = { s: 'load', p: 0, msg: '' }, dog = 0, now = '', restarts = 0; const st = t => $('state').textContent = `${t}（${VER}）`, bar = p => document.querySelector('#bar i').style.width = p + '%';
function onmsg(m) {
  if (m.type === 'load') { eng = { s: 'load', p: Math.min(99, Math.round(m.got / m.total * 100)) }; st(`正在准备识别程序 ${eng.p}%`); work(); }
  else if (m.type === 'start') { eng = { s: 'start' }; st('正在启动识别程序…'); work(); }
  else if (m.type === 'ready') { eng = { s: 'ready' }; ready = true; bar(0); st('已就绪，识别在这台设备上完成'); work(); next(); }
  else if (m.type === 'dead') { if (W) { W.terminate(); W = null; boot2(); } else dead(m.msg); }
  else if (m.type === 'step') { bar(m.p * 100); guard(); }
  else if (m.type === 'done' || m.type === 'fail') {
    clearTimeout(dog); const [n, no] = split(m.id), s = sh(n).get(no), B = bt(n); busy = false; now = ''; bar(0); if (!s) return next(); s.run = false;
    if (m.type === 'done') { restarts = 0; s.lines = m.lines.map(l => l.t); const es = parsePhoto(m.lines, lib); s.rest = es.rest || []; s.many = !!es.rest; small(s); B.items.forEach(unfill); const mv = B.items.find(i => i.id === B.mv?.[no]); s.found = es.length; s.ok = true; es.forEach(e => { if (e.name) e.name = nice(e.name); e.of = es.length; e.ph = no; if (banned(B, e, no)) return; if (mv && es.length === 1) { for (const f of FIELDS) if (!mv[f] && !mv.edited[f] && e[f]) mv[f] = e[f]; mv.src.push(e); if (!mv.photos.includes(no)) mv.photos.push(no); return; } const n0 = B.items.length, it = addEntry(B.items, e, no, () => ({ id: ++B.n }), B.segs || {}); if (B.items.length > n0) reuse(B, it, no); sync(it); }); join(n); again1(B, no); B.stat.push({ id: no, ms: m.ms, n: es.length, turned: m.turned, w: m.width, h: m.height, lines: m.lines.length });
      if (n === cur) $('cinfo').textContent = `第 ${no} 张：` + (es.length ? `识别到 ${es.length} 种药` + (es.some(e => e.name) ? '，' + es.filter(e => e.name).map(e => `${e.name} ${e.strength}`.trim()).join('、') : '，没读到药名，请拍有药名的一面') + (s.rest.length ? `。还有 ${s.rest.length} 行没认出，请看照片` : '') + twice(B, no) : '没有读到药品，请靠近一点、对准标签再拍'); }
    else { s.err = m.msg; B.stat.push({ id: no, err: m.msg }); if (n === cur) $('cinfo').textContent = `第 ${no} 张没有识别成功`; }
    save(n); idb.put(m.id, s); draw(); next();
  }
}
// 刚拍的这张里，有没有前面拍过的药
function twice(B, no) { const m = B.items.filter(i => i.photos.includes(no)), D = m.filter(i => again(i, B.segs).includes(no)), P = suspects(B.items, B.apart).filter(([a, b]) => m.includes(a) !== m.includes(b)); if (D.length || P.length) navigator.vibrate?.(150); return (D.length ? `。${D.map(i => i.name).join('、')} 前面拍过了，没有重复添加` : '') + (P.length ? `。${P.map(p => p[0].name).join('、')} 可能拍重了，拍完请在药单上确认` : ''); }
// 删掉的药，重新识别同一张照片时不再出现
const banned = (B, e, no) => (B.ban || []).some(b => b.photos.includes(no) && (b.name && e.name ? sameName(b.name, e.name) : !b.name && !e.name));
// 重拍的照片：读到的内容归到原来那种药
function again1(B, no) { const t = B.items.find(i => i.id === B.redo?.[no]); if (!t) return; delete B.redo[no]; const x = B.items.filter(i => i !== t && i.photos.length === 1 && i.photos[0] === no); if (x.length === 1 && (!x[0].name || !t.name || sameName(x[0].name, t.name))) fuseIn(B, t, x[0]); else if (!x.length && !t.photos.includes(no)) t.photos.push(no); }
// 重新识别时，同一瓶药沿用原来的编号，电脑上就会补全原来那条，而不是多出一条
const o1list = i => i.src.some(e => e.list); function reuse(B, it, no) { const c = (B.old || []).filter(o => o.photos.includes(no)), o = c.find(o => o.rx.some(r => it.rx.includes(r))) || c.find(o => o.name && it.name && sameName(o.name, it.name)) || (c.length === 1 && !(o1list(it) && c[0].name) ? c[0] : null); if (o) { it.uid = o.uid; it.up = o.up; B.old = B.old.filter(x => x !== o); } }
// 同一瓶的不同侧面合成一条；电脑上多出来的那几条，下次上传时一起收掉
function join(n) {
  const B = bt(n); B.items.forEach(unfill); for (const [a, b] of consolidate(B.items, B.segs || {}, B.apart || {})) { b.name = ''; sync(b); if (b.uid) pend[b.uid] = { uid: b.uid, drop: true }; if (open === b.id) open = a.id; sync(a); }
  if (B.old?.length && ![...sh(n).values()].some(s => !s.ok && !s.err)) { for (const o of B.old) { const H = B.items.filter(i => o.photos.some(p => i.photos.includes(p))), t = H.find(i => o.name && i.name && sameName(o.name, i.name)) || (H.length === 1 && !(o1list(H[0]) && o.name) ? H[0] : null); if (!t && H.length && o.uid && o.up) (B.delMed ??= []).push({ uid: o.uid, was: o.up }); if (t && o.uid) { t.also = [...new Set([...(t.also || []), o.uid])]; pend[o.uid] = { uid: o.uid, drop: true }; } } B.old = []; }
  // 这一组里有的照片什么都没读到：组里只有一种药时，照片也归给它
  const G = {}; for (const p in B.segs || {}) (G[B.segs[p]] ??= []).push(+p); for (const g in G) { const M = B.items.filter(i => i.photos.some(p => G[g].includes(p))); if (M.length === 1 && !M[0].src.some(e => e.list)) for (const p of G[g]) if (sh(n).get(p)?.ok && !M[0].photos.includes(p)) { M[0].photos.push(p); M[0].photos.sort((a, b) => a - b); } }
  B.items.forEach(fill);
}
// 用新版识别程序把这位病人的照片重读一遍。手工改过的药保留
function rescan(n) {
  const B = bt(n), a = [...sh(n)].filter(([, s]) => s.blob); if (!a.length) return; const keepIt = i => Object.keys(i.edited).length || i.pin || !i.photos.length; B.old = B.items.filter(i => !keepIt(i)).map(i => ({ uid: i.uid, name: i.name, photos: i.photos, rx: i.rx, up: i.up })).concat(B.items.flatMap(i => (keepIt(i) ? [] : (i.also || []).map(u => ({ uid: u, photos: i.photos, rx: [] })))));
  for (const i of B.items) if (!keepIt(i)) { i.name = ''; const u = i.uid; sync(i); i.uid = u; } B.items = B.items.filter(keepIt); B.stat = []; for (const [no, s] of a) { s.ok = false; s.err = ''; s.tries = 0; s.lines = null; const k = n + '/' + no; if (!queue.includes(k) && now !== k) queue.push(k); idb.put(k, s); } B.eng = ENG; save(n); draw(); next();
}
function dead(msg) { eng = { s: 'dead', msg }; ready = false; st('识别程序没有启动'); work(); }
async function boot2() { try { main = await import('./worker.js'); await main.load(onmsg); } catch (e) { dead(e.message); } }
function boot() { ready = false; busy = false; eng = { s: 'load', p: 0 }; try { const w = W = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => W === w && onmsg(e.data); w.onerror = () => { if (W !== w) return; w.terminate(); W = null; ready ? revive() : boot2(); }; } catch { W = null; boot2(); } }
// 识别中途卡住或崩溃：重启识别程序，把这一张重新排队
function revive() { clearTimeout(dog); const id = now; now = ''; busy = false; ready = false; W?.terminate(); W = null; if (id) { const [n, no] = split(id), s = sh(n).get(no); if (s) { s.run = false; queue.unshift(id); } } if (++restarts > 4) return dead('连续中断了几次，手机内存可能不够。请关掉其他 App 再重试'); boot(); draw(); }
const guard = () => { clearTimeout(dog); if (W) dog = setTimeout(revive, 60000); };
// 识别用原尺寸；识别完只留长边 2560 的一张，另有小图给列表用
const fit = (c, max, q) => { const k = Math.min(1, max / Math.max(c.width, c.height)), o = document.createElement('canvas'); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return new Promise(r => o.toBlob(b => { o.width = o.height = 0; r(b); }, 'image/jpeg', q)); };
const seturl = s => { if (s.url) URL.revokeObjectURL(s.url); s.url = URL.createObjectURL(s.blob); }, setth = s => { if (s.turl) URL.revokeObjectURL(s.turl); s.turl = s.th ? URL.createObjectURL(s.th) : ''; };
function small(s) { if (s.sm && s.sm.size < s.blob.size) { s.blob = s.sm; s.sha = ''; seturl(s); } if (!s.old) s.small = true; s.sm = null; }
// 旧版拍的照片没有小图：看到这位病人时再补，一张一张来
let thing = false; async function thumbs() { if (thing) return; thing = true; try { for (;;) { const n = cur, e = [...shots].find(([, s]) => !s.th && s.ok && !s.nth); if (!e) break; const [no, s] = e; s.nth = true; try { const b = await createImageBitmap(s.blob, { resizeWidth: 220 }), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); b.close(); s.th = await fit(c, 220, .7); c.width = 0; setth(s); if (sh(n).get(no) === s) idb.put(n + '/' + no, s); strip(); } catch { } } } finally { thing = false; } }
async function decode(f, s) {
  const url = URL.createObjectURL(f), im = new Image(); im.src = url; try { await im.decode(); } catch { throw Error('这张图片打不开'); }
  const k = Math.min(1, 3840 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), out = {}; if (s && !s.small && !s.old) { out.sm = await fit(c, 2560, .85); } if (s && !s.th) out.th = await fit(c, 220, .7); c.width = c.height = 0; return { buf: d.data.buffer, w: d.width, h: d.height, ...out };
}
// 照片存在手机的数据库里，关掉页面也不会丢
const split = k => { const i = k.lastIndexOf('/'); return [k.slice(0, i), +k.slice(i + 1)]; };
const idb = { db: null, async open() { try { this.db = await new Promise((r, j) => { const q = indexedDB.open('iris', 1); q.onupgradeneeded = () => q.result.createObjectStore('ph'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }); } catch { nosave = true; } },
  async run(mode, f) { await opened; return new Promise(r => { if (!this.db) return r(null); try { const t = this.db.transaction('ph', mode), q = f(t.objectStore('ph')); t.oncomplete = () => r(q.result); t.onerror = t.onabort = () => { if (mode === 'readwrite') { nosave = true; draw(); } r(null); }; } catch { nosave = true; r(null); } }); },
  put(k, s) { return this.run('readwrite', o => o.put({ tries: s.tries || 0, blob: s.blob, jpg: !!s.jpg, ok: !!s.ok, err: s.err || '', found: s.found || 0, lines: s.lines || null, rest: s.rest || [], many: !!s.many, small: !!s.small, old: !!s.old, th: s.th || null, sha: s.sha || '' }, k)); }, del(k) { return this.run('readwrite', o => o.delete(k)); }, keys() { return this.run('readonly', o => o.getAllKeys()); }, get(k) { return this.run('readonly', o => o.get(k)); } };
let openOk; const opened = new Promise(r => openOk = r), gone = new Set(); let loading = true; // 数据库打开以前，读写都先等着
function wipe(n) { gone.add(n); if (touched(bt(n).form) && uploaded(bt(n))) put('iris.last.' + n, carry(get('iris.last.' + n, null), bt(n).form)); for (const [i, s] of sh(n)) { URL.revokeObjectURL(s.url); if (s.turl) URL.revokeObjectURL(s.turl); idb.del(n + '/' + i); } sh(n).clear(); SG.wipe(n); for (let i = queue.length; i--;) if (split(queue[i])[0] === n) queue.splice(i, 1); const o = bt(n); BT[n] = { ...fresh(), n: o.n, ph: o.ph }; store(n); if (n === cur) S = BT[n]; }
const uploaded = b => b.how === 'link' && b.rev > 0 && b.rev === b.sentRev; // 只有电脑回复“收到”才算
let redoOf = 0, askDel = 0; // 正在重拍哪一张；正在问要不要连药一起删
// 空间快满时提前说
async function room() { try { const e = await navigator.storage.estimate(); if (e.quota && (e.usage / e.quota > .85 || e.quota - e.usage < 15e7)) $('msg').textContent = '手机给这个页面的空间快用完了，请尽快上传到电脑。'; } catch { } }
// 去掉一张照片（药品怎么处理由调用的地方决定）
function dropPhoto(no) { const s = shots.get(no); if (!s) return; if (s.sha) (S.delPh ??= []).push(s.sha); URL.revokeObjectURL(s.url); if (s.turl) URL.revokeObjectURL(s.turl); shots.delete(no); idb.del(cur + '/' + no); const q = queue.indexOf(cur + '/' + no); if (q >= 0) queue.splice(q, 1); for (const i of S.items) i.photos = i.photos.filter(p => p !== no); if (S.mv) delete S.mv[no]; if (S.segs) delete S.segs[no]; S.stat = S.stat.filter(x => x.id !== no); }
// 去掉一种药。记下来，免得重新识别时又出现；电脑上的那条下次上传时一起处理
function dropMed(i) { if (i.up) (S.delMed ??= []).push({ uid: i.uid, was: i.up }); if (i.photos.length) (S.ban ??= []).push({ name: i.name, photos: [...i.photos] }); i.name = ''; sync(i); S.items = S.items.filter(x => x !== i); if (open === i.id) open = 0; }
// 重拍：旧照片换成新的。只来自这张、又没手工改过的药，等新照片读出来再填
function swap(old, no) {
  if (S.segs?.[old]) S.segs[no] = S.segs[old]; const L = S.items.filter(i => i.photos.includes(old)); for (const i of L) if (i.photos.length === 1 && !Object.keys(i.edited).length && !i.pin) { (S.old ??= []).push({ uid: i.uid, photos: [no], rx: [], up: i.up }); i.name = ''; const u = i.uid; sync(i); i.uid = u; S.items = S.items.filter(x => x !== i); } else if (L.length === 1) (S.redo ??= {})[no] = i.id; dropPhoto(old);
}
// 改归类：这张照片其实是另一种药的
function movePhoto(no, to) {
  if (S.segs) delete S.segs[no]; const from = S.items.filter(i => i.photos.includes(no)); let t = to === 'new' ? null : by(to); if (to === 'new') { const e = from[0]?.src.find(x => x.ph === no) || Object.fromEntries(FIELDS.map(f => [f, ''])); if (from[0]) from[0].src = from[0].src.filter(x => x !== e); t = addEntry([], { rx: '', ...e }, no, () => ({ id: ++S.n })); t.solo = true; S.items.push(t); } if (!t) return;
  for (const f of from) if (f !== t) { f.photos = f.photos.filter(p => p !== no); if (!f.photos.length && !Object.keys(f.edited).length) fuseIn(S, t, f); } if (!t.photos.includes(no)) t.photos.push(no); t.photos.sort((a, b) => a - b); t.pin = true; for (const p of t.photos) if (S.items.filter(i => i.photos.includes(p)).length === 1) (S.mv ??= {})[p] = t.id; fill(t); sync(t); save(); draw();
}
function take(files) {
  if (!cur) return; if (uploaded(S) && (S.made || S.date) !== today()) wipe(cur); gone.delete(cur); S.date ||= today(); S.made ||= today(); if (!shots.size && !loading) S.eng = ENG; // 上次的已上传，这是新的一次访视
  for (const f of files) { const no = ++S.ph, s = { blob: f, url: URL.createObjectURL(f) }; shots.set(no, s); queue.push(cur + '/' + no); idb.put(cur + '/' + no, s); if (redoOf) { swap(redoOf, no); redoOf = 0; } } save(); draw(); next(); room();
}
async function next() {
  if (!ready || busy || !queue.length) return work(); busy = true; const at = queue.findIndex(k => split(k)[0] === cur), id = queue.splice(Math.max(0, at), 1)[0], [n, no] = split(id), s = sh(n).get(no); if (!s) { busy = false; return next(); } s.run = true; now = id; strip(); work();
  try { s.tries = (s.tries || 0) + 1; if (s.tries > 2) throw Error('识别中断过两次。可以点“重新识别”，或重拍一张'); const { sm, th, ...d } = await decode(s.blob, s); if (sm) s.sm = sm; if (th) { s.th = th; setth(s); strip(); } if (!s.jpg) { s.blob = await jpg(d); s.jpg = true; seturl(s); } await idb.put(id, s); if (!ready) return; const x = { id, ...d }; guard(); W ? W.postMessage(x, [x.buf]) : main.read(x, onmsg); } catch (e) { onmsg({ type: 'fail', id, msg: e.message }); }
}
// 照片下面的进度：一直说明现在在做什么
function work() {
  if (!cur) return; const a = [...shots.values()], left = a.filter(s => !s.ok && !s.err).length, bad = a.filter(s => s.err).length, el = $('eng'), btn = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; return b; }; let t = '', b = null;
  if (eng.s === 'dead') { t = `识别程序没有启动：${eng.msg}。照片都已存好。`; b = btn('重试', () => { restarts = 0; main = null; boot(); work(); }); }
  else if (left) t = eng.s === 'load' ? `照片已存好。识别程序还在准备（${eng.p}%），好了会自动识别这 ${left} 张。` : eng.s === 'start' ? `照片已存好，识别程序正在启动，马上开始识别 ${left} 张。` : `正在识别，还剩 ${left} 张…`;
  else if (bad) { t = `${bad} 张没有识别成功。`; b = btn('重新识别', () => { for (const [no, s] of shots) if (s.err) { s.err = ''; s.tries = 0; queue.push(cur + '/' + no); idb.put(cur + '/' + no, s); } draw(); next(); }); }
  else if (a.length) { t = `${a.length} 张照片都识别完了。`; b = btn('全部重新识别', () => rescan(cur)); }
  el.hidden = !t; el.className = eng.s === 'dead' || bad && !left ? 'w' : 'mut'; el.replaceChildren(t, ...(b ? [' ', b] : [])); $('cwait').textContent = eng.s === 'ready' ? (left ? `还有 ${left} 张在识别` : '') : eng.s === 'dead' ? '识别程序没有启动，照片会先存着' : `识别程序准备中 ${eng.p ? eng.p + '%' : ''}，可以先拍`; status();
}
async function jpg(d) { const c = document.createElement('canvas'); c.width = d.w; c.height = d.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d.buf), d.w, d.h), 0, 0); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); c.width = 0; if (!b) throw Error('照片存不下来，手机空间可能不够'); return b; }
// ---- 病人 ----
const nid = s => String(s ?? '').replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toUpperCase().replace(/[^A-Z0-9]/g, '');
function near(a, b) { // 只差一位，或相邻两位颠倒
  if (a === b || Math.abs(a.length - b.length) > 1) return false; let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } if (p[b.length] === 1) return true;
  if (a.length !== b.length) return false; const d = [...a].map((c, i) => c !== b[i] ? i : -1).filter(i => i >= 0); return d.length === 2 && d[1] - d[0] === 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]];
}
const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean), VIT = ['sys', 'dia', 'hr', 'rr', 'spo2', 'temp', 'weight'], infoN = n => { const i = bt(n).info || {}; return lines(i.kw).filter(x => !/[:：]$/.test(x)).length; }, hasInfo = n => { const i = bt(n).info || {}; return infoN(n) > 0 || !!i.adverse || VIT.some(k => i[k]); };
const full = n => bt(n).items.length > 0 || sh(n).size > 0 || hasInfo(n) || touched(bt(n).form) || !!bt(n).sign?.at, ctxOf = n => { const d = people[n]?.dob, v = bt(n).date || today(); return { age: d ? +v.slice(0, 4) - +d.slice(0, 4) - (v.slice(5) < d.slice(5) ? 1 : 0) : 0, meds: bt(n).items.length, day: v, aide: people[n]?.sg?.aide || '', ph: phOf(bt(n).items) }; }, phOf = L => { const c = {}; for (const i of L) if (i.pharmacy) (c[i.pharmacy] ??= { n: 0, name: i.pharmacy, phone: '' }, c[i.pharmacy].n++, c[i.pharmacy].phone ||= i.phone || ''); return Object.values(c).sort((a, b) => b.n - a.n)[0] || null; }, kindOf = n => bt(n).form?.kind || (people[n]?.fi || people[n]?.sg?.first ? 'initial' : 're'), FM = n => ({ s: {}, ...(bt(n).form || {}), kind: kindOf(n) }), formN = n => { const i = bt(n).info || {}; return Object.values(progress(FM(n), ctxOf(n))).reduce((t, x) => t + x.left.length, 0) + (VIT.some(k => i[k]) ? 0 : 1); }, waiting = () => Object.keys(people).filter(n => full(n) && !uploaded(bt(n)));
function go(n) { cur = n; if (n) { S = bt(n); shots = sh(n); } else { S = fresh(); shots = new Map(); } put('iris.cur1', n); view = open = 0; say(''); draw(); scrollTo(0, 0); }
const us = d => /^\d{4}-\d\d-\d\d$/.test(d || '') ? d.slice(5, 7) + '/' + d.slice(8) + '/' + d.slice(0, 4) : '';
const upl = n => { const b = bt(n); if (uploaded(b)) return ['ok', `已上传到电脑 ${b.sent}`]; if (b.fail) return ['bad', `没有上传成功：${b.fail}`]; if (b.how === 'link') return ['todo', `${b.sent} 上传过，之后又有改动，请再上传`]; if (b.fileAt) return ['todo', `${b.fileAt} 存成了文件，还没有确认电脑收到`]; return ['todo', '还没有上传到电脑']; };
const sgT = n => { const s = bt(n).sign; return s?.paper ? '有纸质签字' : s?.at ? '已签字' : s?.got?.length ? '签字没完成' : ''; };
const mark = { ok: '✓', bad: '✕', todo: '↑' }, left = n => [...sh(n).values()].filter(s => !s.ok && !s.err).length;
// 预约：已约好、还没填的排最前，按日期时间排；填了以后显示原来的状态，上传完就离开预约区
const dplus = (d, k) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + k); return x.toLocaleDateString('sv'); }, apOf = n => people[n]?.ap?.d ? people[n].ap : null, forAp = n => full(n) && (bt(n).date || today()) >= dplus(apOf(n).d, -3), booked = n => !!apOf(n) && !(forAp(n) && uploaded(bt(n)));
const dayCn = d => { const t = today(), k = d === t ? '今天 ' : d === dplus(t, 1) ? '明天 ' : d === dplus(t, 2) ? '后天 ' : ''; return `${k}${d.slice(5, 7)}/${d.slice(8)} 周${'日一二三四五六'[new Date(d + 'T12:00:00').getDay()]}`; };
const apTag = n => { const a = apOf(n); return a && booked(n) && !forAp(n) ? `<span class="ap">已约好</span><br>` : ''; }, where = n => { const a = apOf(n); return a ? (a.na ? `<span class="na">新地址：${esc(a.na)}</span><br>` : a.ad ? `<span class="mut">${esc(a.ad)}</span><br>` : '') : ''; };
function apBox() {
  const p = people[cur] || {}, a = p.ap, x = $('apb'); x.hidden = !a && !p.nt && !p.cs; if (x.hidden) return; const geo = t => `<a class="bt" href="geo:0,0?q=${encodeURIComponent(t)}">导航</a>`, L = [];
  if (a) L.push(`<b>${booked(cur) ? '已约好' : '预约'} ${esc(dayCn(a.d))} ${esc(a.t || '（没写时间）')}</b>${a.by ? `<span class="mut">　确认人：${esc(a.by)}</span>` : ''}`); if (!a && p.cs) L.push(`<b>${esc(p.cs)}</b>`); if (a?.na) L.push(`<span class="na">新地址：${esc(a.na)}</span> ${geo(a.na)}`); if (a?.ad) L.push(`${a.na ? '<span class="mut">名单地址：' : '<span>地址：'}${esc(a.ad)}</span> ${a.na ? '' : geo(a.ad)}`);
  if (a?.ph?.length) L.push(a.ph.map(q => `<a class="bt" href="tel:${esc(q.n.replace(/[^\d+]/g, ''))}">☎ ${esc(q.n)}</a>`).join(' ')); if (p.nt) L.push(`<span class="mut">备注：${esc(p.nt)}</span>`); x.innerHTML = L.map(t => `<div>${t}</div>`).join('');
}
const tagOf = n => { if (!full(n)) return people[n].wk ? '<span class="mut">本周</span>' : ''; const [k, t] = upl(n), l = left(n); return `<span class="mut">${sh(n).size} 张照片，${bt(n).items.length} 种药${infoN(n) ? `，${infoN(n)} 条关键词` : ''}${touched(bt(n).form) ? `，${formN(n) ? `评估还差 ${formN(n)} 项` : '评估已完成'}` : ''}${sgT(n) ? `，${sgT(n)}` : ''}${l ? `，${l} 张还在识别` : ''}</span><br><span class="u-${k}">${mark[k]} ${esc(t)}</span>`; };
// 当前病人的状态，以及一排可以直接切换的病人
function status() {
  if (!cur) return; apBox(); $('ust').innerHTML = full(cur) ? tagOf(cur) : '<span class="mut">还没有内容</span>'; $('kwn').textContent = infoN(cur) ? `${infoN(cur)} 条` : ''; $('fmn').textContent = formN(cur) ? `还差 ${formN(cur)} 项` : '已完成 ✓'; $('sgn').textContent = S.sign?.at ? '已签 ✓' : S.sign?.got?.length ? '没签完' : ''; $('phn').textContent = S.items.length ? `${S.items.length} 种药` : shots.size ? `${shots.size} 张` : ''; const old = full(cur) && uploaded(S) && S.made && S.made !== today(); $('again').hidden = !old; if (old) $('againt').textContent = `上次访视（${us(S.date)}）已上传。`; const L = Object.keys(people).filter(n => full(n) || n === cur).sort();
  $('chips').innerHTML = L.map(n => { const k = full(n) ? upl(n)[0] : ''; return `<button data-chip="${esc(n)}" aria-pressed="${n === cur}"><b>${esc(people[n].id)}</b><span>${k ? `<i class="u-${k}">${mark[k]}</i> ${sh(n).size} 张，${bt(n).items.length} 种药` : '还没有内容'}</span></button>`; }).join('') + '<button data-chip="">全部病人<span>选择或新建</span></button>';
}
$('chips').onclick = e => { const b = e.target.closest('[data-chip]'); if (b && b.dataset.chip !== cur) go(b.dataset.chip); };
function pats() {
  const q = $('pq').value.trim(), k = nid(q), w = q.toLowerCase(), t0 = today(), rank = n => booked(n) ? (apOf(n).d >= t0 ? 0 : 1) : full(n) && !uploaded(bt(n)) ? 2 : people[n].wk ? 3 : full(n) ? 4 : 5, key = n => rank(n) < 2 ? apOf(n).d + (apOf(n).k || '99:99') : '';
  const L = Object.keys(people).filter(n => !q || (k && n.includes(k)) || (people[n].name || '').toLowerCase().includes(w)).sort((a, b) => rank(a) - rank(b) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) || (a < b ? -1 : 1));
  let grp = null; const head = n => { const r = rank(n), g = r === 0 ? dayCn(apOf(n).d) : r === 1 ? '预约日期已过，还没有记录' : '其他病人'; if (g === grp || !L.some(booked)) return ''; grp = g; return `<h3 class="dayh">${esc(g)}</h3>`; };
  $('plist').innerHTML = L.slice(0, 60).map(n => `${head(n)}<button class="pt" data-pt="${esc(n)}">${booked(n) ? `<span class="tm">${rank(n) === 1 ? esc(dayCn(apOf(n).d)) + ' ' : ''}${esc(apOf(n).t || '没写时间')}</span>` : ''}<b>${esc(people[n].id)}</b> ${esc(people[n].name)} <span class="mut">${esc(us(people[n].dob))}</span><br>${apTag(n)}${booked(n) ? where(n) : ''}${!apOf(n) && people[n].cs ? `<span class="cs">${esc(people[n].cs)}</span><br>` : ''}${people[n].nt ? `<span class="mut">备注：${esc(people[n].nt)}</span><br>` : ''}${tagOf(n)}</button>`).join('') + (L.length > 60 ? '<p class="mut">只显示前 60 位，请搜索。</p>' : '') || `<p class="mut" style="padding:12px 0">${q ? '没有找到这位病人，可以新建。' : '还没有病人。请新建，或先和电脑连接一次，自动取得名单。'}</p>`;
  const c = waiting().length; $('sync').textContent = c ? `上传到电脑（${c} 位病人）` : '和电脑同步名单、药库'; $('sync2').textContent = c > 1 ? `上传到电脑（${c} 位病人一起传）` : '上传到电脑';
}
function newForm(show) { $('nf').hidden = !show; $('pnew').hidden = show; $('nmsg').replaceChildren(); if (show) { const q = $('pq').value.trim(); $('n-id').value = /\d/.test(q) ? q : ''; $('n-name').value = /\d/.test(q) ? '' : q; $('n-dob').value = ''; $('n-dob').max = today(); $('n-id').focus(); } }
function create(sure) {
  const id = $('n-id').value.trim().toUpperCase(), n = nid(id), m = $('nmsg'), b = (t, f) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = t; x.onclick = f; return x; }, done = x => { newForm(false); $('pq').value = ''; go(x); };
  if (n.length < 4) return m.replaceChildren('请填写完整的 Admission ID（至少 4 位字母或数字）'); if (people[n]) return m.replaceChildren(`这位病人已经有了：${people[n].id} ${people[n].name} `, b('打开', () => done(n)));
  const c = Object.keys(people).filter(x => near(n, x)).slice(0, 3); if (c.length && !sure) return m.replaceChildren(`您输入的是 ${id}，与已有编号很接近，是否输错？ `, ...c.map(x => b('打开 ' + people[x].id, () => done(x))), b('没有错，新建', () => create(true)));
  people[n] = { id, name: $('n-name').value.trim(), dob: $('n-dob').value, mine: true }; put('iris.pts1', people); done(n);
}
$('plist').onclick = e => { const b = e.target.closest('[data-pt]'); if (b) go(b.dataset.pt); }; $('pq').oninput = pats; $('pnew').onclick = () => newForm(true); $('n-no').onclick = () => newForm(false); $('nf').onsubmit = e => { e.preventDefault(); create(false); }; $('n-id').oninput = () => $('nmsg').replaceChildren();
$('vdate').onchange = e => { const v = e.target.value; if (v) { S.date = v; save(); FU.soon(); } };
// ---- 访视关键词和体征 ----
// 评估里已经有的内容，不再当快捷词
const OVER = /^(flu shot|no falls|lungs? clear|skin intact|denies pain|no pain|occasional dizziness|pill box|no hospitalization)/i, quick = () => pref.kw.filter(k => !OVER.test(k));
let pref = { kw: ['HHA present during visit', 'Family present during visit', 'Interpreter used', 'Needs medication refill', 'PCP follow-up scheduled'], temp_unit: 'F', weight_unit: 'lbs', rn: 'Kevin Gao', ...get('iris.pref1', {}) };
const INFO = ['kw', 'adverse', ...VIT, 'temp_unit', 'weight_unit'], low = x => x.toLowerCase();
function kwb() { const h = lines($('i-kw').value).map(low); $('kwb').innerHTML = quick().map((k, i) => `<button data-kw="${i}" aria-pressed="${h.includes(low(k))}">${esc(k)}</button>`).join(''); }
function info() { const i = S.info || {}; for (const k of INFO) { const e = $('i-' + k); if (e !== document.activeElement) e.value = i[k] ?? pref[k + ''] ?? ''; } if ($('i-kw') !== document.activeElement) $('i-kw').value = i.kw || ''; kwb(); }
function setInfo() { const i = S.info ||= {}; for (const k of INFO) i[k] = k === 'kw' ? $('i-kw').value : $('i-' + k).value.trim(); S.date ||= today(); S.made ||= today(); save(); kwb(); }
$('p2').addEventListener('input', e => { if (cur && e.target.id?.startsWith('i-')) setInfo(); });
$('kwb').onclick = e => { const b = e.target.closest('[data-kw]'); if (!b) return; const k = quick()[+b.dataset.kw], L = lines($('i-kw').value), has = L.some(x => low(x) === low(k)); $('i-kw').value = (has ? L.filter(x => low(x) !== low(k)) : [...L, k]).join('\n'); setInfo(); };
$('vitbox').addEventListener('input', () => { if (cur) setInfo(); });
const TABS = [['s3', 'p3'], ['s1', 'p1'], ['s2', 'p2'], ['s4', 'p4']]; for (const [a, b] of TABS) $(a).onclick = () => { for (const [x, y] of TABS) { $(x).setAttribute('aria-selected', x === a); $(y).hidden = y !== b; } put('iris.tab', a); if (b === 'p3') { FU.who = cur; FU.draw(); } if (b === 'p4') SG.draw(true); };
// ---- 评估表 ----
// 签字页。上次的已上传、今天再签，就是新的一次访视
const past = () => uploaded(S) && (S.made || S.date) !== today(), SG = signUI({ box: $('p4'), lay: $('sgk'), esc, get, put, idb, today, save, cur: () => cur, S: () => S, person: () => people[cur], date: () => past() ? today() : S.date || today(), sha: b => IrisLink.sha(b), rn: () => pref.rn, kind: () => kindOf(cur), redraw: () => draw(), begin: keep => { if (!keep && past()) wipe(cur); gone.delete(cur); S.date ||= today(); S.made ||= today(); save(); }, out: async (blob, name) => {
  const f = new File([blob], name, { type: 'application/pdf' }); try { if (window.top !== window) { const d = await window.claude?.use?.('downloads'); if (!d) throw Error('这里不能存文件，请用浏览器打开这个页面再试'); await d.save({ filename: name, data: blob }); } else if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } return '已保存。'; } catch (e) { if (e.name === 'AbortError' || e.code === 'declined') return '没有保存。'; throw Error('没有存成：' + (e.message || '请再试一次')); } } });
const FU = mountForm($('p3'), { get: () => { S.form ||= { s: {} }; S.form.s ||= {}; return cur ? FM(cur) : S.form; }, kind: k => { S.form ||= { s: {} }; S.form.kind = k; save(); draw(); }, set: (id, x) => { S.form ||= { s: {} }; S.form.kind ||= kindOf(cur); S.form.s[id] = x; S.date ||= today(); S.made ||= today(); save(); }, last: () => cur ? get('iris.last.' + cur, null) : null, ctx: () => cur ? ctxOf(cur) : {}, more: g => g === 'body' && !VIT.some(k => (S.info || {})[k]) ? 1 : 0, extra: g => g === 'body' ? `<div class="fm-s"><h3><span class="fm-n">${numOf(cur ? FM(cur) : null).vital}</span>生命体征 <small class="fm-m">每次都要量</small></h3><div id="vitslot"></div></div>` : '', after: el => { (el.querySelector('#vitslot') || VH).append(VB); } }), VB = $('vitbox'), VH = VB.parentNode; // 体征的输入框不在“身体”页时放回原处，不能离开页面，否则拍照和换病人会出错
$('againb').onclick = () => { wipe(cur); view = open = 0; draw(); };
// ---- 界面 ----
function strip() { const x = $('strip').scrollLeft; $('strip').innerHTML = [...shots].map(([id, s]) => `<button data-see="${id}" aria-label="第 ${id} 张">${s.turl ? `<img src="${s.turl}" alt="">` : '<i class="ph0"></i>'}<span>${s.err ? '失败' : s.ok ? s.found + ' 种药' : s.run ? '识别中…' : '等待识别'}</span></button>`).join(''); $('strip').scrollLeft = x; }
function see() {
  const s = shots.get(view); $('see').hidden = !s; if (!s) return; const L = S.items.filter(i => i.photos.includes(view)), only = L.filter(i => i.photos.length === 1), nm = i => esc(i.name || '药名未读到');
  $('see').innerHTML = `<img src="${s.url}" alt="第 ${view} 张照片"><p class="mut">第 ${view} 张${L.length ? '，归到：' + L.map(nm).join('、') : s.ok ? '，没有归到药品' : ''}</p>${askDel === view ? `<div class="w">删除这张照片？${only.length ? `<br>只在这张里拍到的药：${only.map(nm).join('、')}` : ''}<div class="act">${only.length ? '<button data-pd="all">连药一起删</button><button data-pd="one">只删照片，留下药</button>' : '<button data-pd="one">删除</button>'}<button data-pd="no">不删</button></div></div>` : `<div class="act"><button data-pd="ask">删除这张</button><button data-pd="redo">重拍</button>${L.length < 2 ? `<select id="mv" aria-label="改归到另一种药" style="min-height:44px;border:1px solid var(--line);border-radius:10px;background:var(--bg);max-width:100%"><option value="">改归到…</option>${S.items.filter(i => !L.includes(i)).map(i => `<option value="${i.id}">${nm(i)} ${esc(i.strength)}</option>`).join('')}${!L.length || L[0].photos.length > 1 ? '<option value="new">新建一种药</option>' : ''}</select>` : ''}<button data-see="${view}">收起</button></div>`}<details><summary class="mut">${s.err ? esc(s.err) : s.lines ? '手机读到的文字' : '还没识别完'}</summary><pre>${esc((s.lines || []).join('\n'))}</pre></details>`;
}
function warn(i) {
  const w = []; if (!i.name) w.push('没读到药名。请转到有药名的一面再拍，或点开填写。'); else if (i.how === 'fixed' && !i.edited.name) w.push(`药名按药名清单校正过，标签原文：${i.raw}`); else if (i.how === 'alias' && !i.edited.name) w.push(`标签读成“${i.raw}”，已按药库改正。`); else if (i.how === 'unsure' && !i.edited.name) w.push('药名像是读错了，也可能是容易混淆的药，没有自动改，请对照照片。'); else if (i.how === 'unknown' && !i.edited.name) w.push(rx.v ? '药库和官方药名库里都没有这个药，请看一眼拼写。' : '药库里没有这个药，请看一眼拼写。');
  const L0 = i.src.find(e => e.list); if (L0) w.push(`药单原文：${L0.line}${L0.aside ? `（旁边写着 ${L0.aside}）` : ''}`); if (i.auto?.frequency) w.push('药单没写频次，按默认 QD 填了 daily。'); else if (L0 && !i.frequency) w.push(L0.unread ? '药单上写了用法，但没认出来，请对照照片填写。' : weeklyish(i) ? '药单没写频次。这种药通常不是每天一次，没有按 QD 填，请核对。' : '药单没写频次。');
  if (i.name && oddStrength(i.name, i.strength)) w.push(`官方药名库里没有 ${i.strength} 这个规格，请对照标签。`);
  if (i.mixed) w.push(`第 ${i.mixed.join('、')} 张是同一组拍的，但读到了不同的药，没有合并。是不是忘了按“下一瓶”？如果其实是同一瓶，请改归类。`);
  for (const f in i.conflict) if (!i.edited[f]) w.push(`${LBL[f]}在另一张照片里是“${i.conflict[f]}”。`); if (i.stores.length > 1) w.push(`两家药房都配了这种药，可能重复配药：${i.stores.join('、')}`); if (i.note?.startsWith('标签')) w.push(i.note + '。'); if (i.guess?.length) w.push(`第 ${i.guess.join('、')} 张没拍到药名，按连续拍摄和相同用法归到这一瓶。不对的话点开可以拆开。`); if (i.same && !i.guess?.includes(i.same)) w.push(`第 ${i.same} 张只看到相同的用法，按同一瓶处理。`); return w;
}
const head = i => { const nd = need(i), d = daily(i), sg = [i.dose, i.frequency, i.route].filter(Boolean).join('，'); return `<b>${esc(i.name || '药名未读到')} ${esc(i.strength)} <span style="font-weight:400">${esc(nice(i.form))}</span></b><span>${esc(sg) || '用法未读到'}${i.prn ? '（' + esc(i.prn) + '）' : ''}${i.note && !i.note.startsWith('标签') ? '，' + esc(i.note) : ''}</span><br>${d.value ? `<em>每日总量 ${esc(d.value)}${d.kind === 'est' ? ' 估算' : ''}</em><br>` : d.kind === 'nondaily' ? '<span class="mut">不是每天用药</span><br>' : ''}${nd.length ? `<span class="need">缺：${nd.map(f => LBL[f]).join('、')}</span><br>` : ''}<span class="mut">${esc([i.pharmacy, i.photos.length ? '照片 ' + i.photos.join('、') : '手工添加'].filter(Boolean).join('　'))}</span>${warn(i).map(x => `<span class="w">${esc(x)}</span>`).join('')}`; };
function list() {
  $('cnt').textContent = S.items.length ? `共 ${S.items.length} 种药` : '还没有药品'; $('tip').hidden = S.items.length > 0; dups(); const R = [...shots].filter(([, s]) => s.rest?.length); $('rest').hidden = !R.length; $('rest').textContent = R.map(([n, s]) => `第 ${n} 张药单有 ${s.rest.length} 行没认成药：${s.rest.join('；')}。如果是药，请点“手工加一条”。`).join('\n');
  $('list').innerHTML = S.items.map(i => `<div class="d" data-id="${i.id}"><button data-open="${i.id}" aria-expanded="${open === i.id}">${head(i)}</button>${open === i.id ? `<div class="f">${FIELDS.map(f => `<label class="${f === 'name' ? 'full' : ''}">${LBL[f]}${['form', 'dose', 'frequency', 'route'].includes(f) ? '（必填）' : ''}<input id="e-${i.id}-${f}" data-f="${f}" value="${esc(i[f])}" autocomplete="off"${f === 'name' ? ' autocapitalize="off" spellcheck="false"' : ''}>${['name', 'strength', 'dose', 'frequency'].includes(f) ? `<span class="sug${f === 'name' ? '' : ' row'}" data-sug="${f}"></span>` : ''}</label>`).join('')}</div><div class="act">${S.items.length > 1 ? `<select id="m-${i.id}" data-merge aria-label="合并到另一条" style="min-height:44px;border:1px solid var(--line);border-radius:10px;background:var(--bg);max-width:100%"><option value="">和另一条合并…</option>${S.items.filter(x => x !== i).map(x => `<option value="${x.id}">${esc(x.name || '药名未读到')} ${esc(x.strength)}</option>`).join('')}</select>` : ''}${i.src.length > 1 ? '<button data-split>拆开成几条</button>' : ''}<button data-del>删除</button><button data-open="${i.id}">完成</button></div>` : ''}</div>`).join('');
}
const ownRow = (k, d) => `<div class="d"><b>${esc(d.name)}</b><span class="mut">${esc([...d.strengths, ...d.forms.map(nice)].join('，'))}${d.strengths.length ? '；' : ''}遇到 ${+d.count} 瓶${d.trusted ? '' : '；拼写待核对'}</span>${d.aliases.length ? `<br><span class="mut">会自动改对：${esc(d.aliases.join('，'))}</span>` : ''}</div>`;
function libs() {
  const at = get('iris.libat', ''), text = $('q').value.trim(); $('libt').textContent = (at ? '上次和电脑同步：' + at : '还没有和电脑同步过。') + (rx.v ? `；美国官方药名库 ${rx.v.slice(0, 4)} 年 ${+rx.v.slice(4)} 月版，${Object.keys(rx.d).length} 个药名` : '；手机上还没有美国官方药名库，和电脑扫码同步一次就会传过来。'); $('libn').textContent = Object.keys(lib).length || '';
  if (key(text).length < 2) { const L = Object.entries(lib).sort((a, b) => a[0] < b[0] ? -1 : 1); $('lib').innerHTML = L.length ? L.map(([k, d]) => ownRow(k, d)).join('') : '<p class="mut" style="padding:12px 0">自己的药库还是空的，拍过的药会自动出现。上面可以搜索官方药名库。</p>'; return; }
  const H = findDrugs(text, lib, 40), own = H.filter(x => x.own && lib[x.key]), off = H.filter(x => !own.includes(x)); $('lib').innerHTML = (own.length ? '<h3 style="margin:8px 0">自己的药库</h3>' + own.map(x => ownRow(x.key, lib[x.key])).join('') : '') + (off.length ? '<h3 style="margin:14px 0 8px">官方和内置药名</h3>' + off.map(x => `<div class="d"><b>${esc(nice(x.key))}</b><span class="mut">${esc([x.note, x.strengths.slice(0, 12).join('，') + (x.strengths.length > 12 ? ' 等' : '')].filter(Boolean).join('；'))}</span>${cur ? `<div class="act"><button data-give="${esc(x.key)}">加到 ${esc(people[cur].id)} 的药单</button></div>` : ''}</div>`).join('') : '') || '<p class="mut" style="padding:12px 0">没有找到相近的药名。</p>';
}
$('lib').onclick = e => { const b = e.target.closest('[data-give]'); if (!b || !cur) return; const i = { id: ++S.n, rx: [], photos: [], src: [], edited: { name: true }, conflict: {}, stores: [], how: 'exact', raw: '', note: '' }; FIELDS.forEach(f => i[f] = ''); i.name = nice(b.dataset.give); fill(i); S.items.push(i); S.date ||= today(); S.made ||= today(); sync(i); save(); b.disabled = true; b.textContent = '已加入，用法请到药单里填'; list(); status(); pats(); };
function draw() { $('ld').hidden = !loading || !cur; $('v0').hidden = !!cur; $('v1').hidden = !cur; pats(); if (cur) { const p = people[cur]; $('who').textContent = `${p.id} ${p.name}`; $('vdate').value = S.date || today(); info(); work(); if (!$('p3').hidden) { if (FU.who !== cur) { FU.who = cur; FU.draw(); } else FU.soon(); } if (!$('p4').hidden) SG.draw(); } const a = document.activeElement, id = a?.id, p = a?.selectionStart; strip(); see(); list(); libs(); thumbs(); if (id?.startsWith('e-') && $(id)) { $(id).focus({ preventScroll: true }); try { $(id).setSelectionRange(p, p); } catch { } } if (nosave) $('msg').textContent = '这个浏览器不允许保存，关掉页面后记录会丢失。请不要用无痕模式。'; }
const say = (t, b = 'msg') => { $(b).textContent = t; }, by = id => S.items.find(i => i.id === +id);
async function copy(t, b, box) { try { await navigator.clipboard.writeText(t); say('已复制，可以直接粘贴给 Claude 或发给自己。', b); } catch { const x = document.createElement('textarea'); x.value = t; x.style.width = '100%'; x.rows = 6; $(b).replaceChildren('浏览器不让自动复制，请长按下面的文字全选复制。', x); } }
for (const f of ['f1', 'f2']) $(f).addEventListener('change', e => { take([...e.target.files]); e.target.value = ''; });
// 页面内连续拍照：不离开页面，拍一张识别一张
let cam = null, camT = 0, shotN = 0, segId = '', mine = [], snapping = false; const BEST = [{ width: { ideal: 3840 }, height: { ideal: 2160 } }, { width: { ideal: 1920 }, height: { ideal: 1080 } }, {}], nap = ms => new Promise(r => setTimeout(r, ms)), camSay = t => $('cinfo').textContent = t;
const shut = () => { camT++; cam?.getTracks().forEach(t => t.stop()); cam = null; snapping = false; $('camv').hidden = true; $('cv').srcObject = null; }, camEnd = () => { redoOf = 0; shut(); shotN = 0; segId = ''; mine = []; };
// 打开摄像头。被别的程序占着或打不开时，自动降低清晰度再试；期间又点了关闭就作废
async function camOpen(from = 0) {
  const me = ++camT; let last; cam?.getTracks().forEach(t => t.stop()); cam = null; for (let k = from; k < BEST.length + 1; k++) { let c; try { c = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, ...BEST[Math.min(k, 2)] } }); } catch (e) { last = e; if (e.name === 'NotAllowedError' || camT !== me) break; await nap(500); if (camT !== me) return false; continue; }
    if (camT !== me || document.hidden) { c.getTracks().forEach(t => t.stop()); if (camT === me) shut(); return false; } cam = c; c.getVideoTracks()[0].onended = () => { if (cam === c) camSay('摄像头断开了，再按一次快门会重新打开。'); }; const v = $('cv'); v.srcObject = c; await v.play().catch(() => {}); return true; } throw last || Error('摄像头打不开');
}
$('cam').onclick = async () => {
  if (!cur || !$('camv').hidden) return; $('cerr').hidden = true; $('cwho').textContent = `${people[cur]?.id || cur} ${people[cur]?.name || ''}`; $('cnum').textContent = '完成'; camSay('正在打开摄像头…');
  try { if (!navigator.mediaDevices?.getUserMedia) throw Error('这里不能直接打开摄像头'); $('camv').hidden = false; work(); if (await camOpen()) camSay(redoOf ? `重拍第 ${redoOf} 张。拍好后自动换掉原来那张` : '让标签占满画面宽度。一瓶可以拍几张，拍完按“下一瓶”。药单直接拍'); }
  catch (e) { shut(); $('cerr').hidden = false; $('cerrt').textContent = e.name === 'NotAllowedError' ? '没有允许使用摄像头，或这里不能直接打开摄像头。' : e.name === 'NotReadableError' ? '摄像头正被别的程序占用。请关掉其他用摄像头的程序再试。' : '摄像头打不开。'; }
};
const nextOne = () => { if (!mine.length) return; S.segs ??= {}; if (!segId) { segId = uid().slice(0, 8); mine.forEach(p => S.segs[p] = segId); } segId = uid().slice(0, 8); mine = []; join(cur); save(); draw(); camSay(`好，拍第 ${new Set(Object.values(S.segs)).size + 1} 瓶。这一瓶不管拍几张，都合成一条`); }; $('cnext').onclick = nextOne;
// 从画面取一张。4K 存不成时缩小一半再存
async function grab() { const v = $('cv'); for (const k of [1, .5]) { const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); if (!c.width) return null; const x = c.getContext('2d'); if (!x) continue; x.drawImage(v, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); c.width = c.height = 0; if (b) return b; } return null; }
const live = () => cam && cam.getVideoTracks()[0]?.readyState === 'live' && $('cv').videoWidth > 0 && $('cv').readyState > 1;
// 按快门：画面还没出来就等一等；摄像头断了就重新打开；没拍成一定说出来，不会没有反应
$('shut').onclick = async () => {
  if (snapping || $('camv').hidden) return; snapping = true; const who = cur;
  try { let b = null; for (let t = 0; t < 2 && !b; t++) { if (!live()) { camSay('摄像头正在启动，好了马上拍…'); if (cam && cam.getVideoTracks()[0]?.readyState !== 'live') { if (!await camOpen(1)) return; } for (let i = 0; i < 60 && !live(); i++) { await nap(100); if ($('camv').hidden) return; } } if (live()) { $('camv').classList.add('fl'); setTimeout(() => $('camv').classList.remove('fl'), 120); b = await grab(); } if (!b && !t && !await camOpen(1)) return; }
    if ($('camv').hidden || cur !== who) return; if (!b) throw Error(); take([b]); mine.push(S.ph); if (segId) { (S.segs ??= {})[S.ph] = segId; save(); } $('cnum').textContent = `完成（${++shotN} 张）`; camSay(segId ? `这一瓶拍了 ${mine.length} 张。拍完这一瓶，按“下一瓶”` : `拍好 ${mine.length} 张。换另一瓶前，按“下一瓶”`); }
  catch { if (!$('camv').hidden) camSay('这一张没有拍成，请再按一次。还不行就点“完成”，改用系统相机。'); } finally { snapping = false; }
};
$('cdone').onclick = () => { camEnd(); draw(); }; document.addEventListener('visibilitychange', () => { if (document.hidden && !$('camv').hidden) camEnd(); });
// 手机的返回键：先关相机或窗口，再回病人列表，最后才离开页面。内容一直都在
const top1 = window.top === window, hold = () => { if (top1 && history.state?.iris !== 1 && (cur || !$('camv').hidden || !$('link').hidden)) history.pushState({ iris: 1 }, ''); }; document.addEventListener('click', hold);
addEventListener('popstate', () => { if (!$('camv').hidden) camEnd(); else if (!$('link').hidden) $('lclose').click(); else if (cur) return go(''); else return; draw(); if (cur) hold(); });
$('see').addEventListener('change', e => { if (e.target.id === 'mv' && e.target.value) movePhoto(view, e.target.value); });
$('see').addEventListener('click', e => { const k = e.target.closest('[data-pd]')?.dataset.pd; if (!k) return; if (k === 'ask') { askDel = view; return see(); } if (k === 'no') { askDel = 0; return see(); } if (k === 'redo') { redoOf = view; $('cam').click(); return; } const no = view; if (k === 'all') for (const i of S.items.filter(i => i.photos.length === 1 && i.photos[0] === no)) dropMed(i); dropPhoto(no); askDel = view = 0; save(); draw(); });
$('strip').onclick = $('see').onclick = e => { const b = e.target.closest('[data-see]'); if (b) { askDel = 0; view = view === +b.dataset.see ? 0 : +b.dataset.see; see(); } };
$('list').addEventListener('input', e => { const f = e.target.dataset.f; if (!f) return; const c = e.target.closest('.d'), i = by(c.dataset.id); i[f] = e.target.value; i.edited[f] = true; fill(i); for (const g of ['form', 'dose', 'frequency', 'route']) { const x = $(`e-${i.id}-${g}`); if (x && x !== e.target) x.value = i[g]; } if (f === 'pharmacy' && i.stores.length < 2) i.stores = i.pharmacy ? [i.pharmacy] : []; save(); c.querySelector('button').innerHTML = head(i); });
// 边打边提示：药名列出相近的药，规格列出官方清单里有的，点一下填入
const QUICK = { dose: ['1 tablet', '1 capsule', '2 tablets', '2 capsules', '1/2 tablet'], frequency: ['daily', '2 times daily', '3 times daily', 'at bedtime', 'as needed'] }; // 点一下就填，剂型跟着填上
function suggest(e) {
  const f = e.dataset.f, box = e.parentNode.querySelector('[data-sug]'); document.querySelectorAll('[data-sug]').forEach(x => { if (x !== box) x.replaceChildren(); }); if (!box) return; const i = by(e.closest('.d').dataset.id);
  const L = f === 'name' ? findDrugs(e.value, lib, 8).filter(x => x.key !== key(e.value)).map(x => [lib[x.key]?.name || nice(x.key), x.own ? '自己的药库' : x.note]) : QUICK[f] ? (!e.value || i.auto?.[f] ? QUICK[f].map(x => [x, '']) : []) : strengthsOf(i.name).filter(x => !e.value || key(x).startsWith(key(e.value)) && key(x) !== key(e.value)).slice(0, 14).map(x => [x, '']);
  box.replaceChildren(...L.map(([v, n]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = v; b.textContent = v; if (n) { const t = document.createElement('span'); t.className = 'mut'; t.textContent = ' ' + n; b.append(t); } return b; }));
}
let sugT = 0; $('list').addEventListener('input', e => { if (e.target.dataset.f) { clearTimeout(sugT); const x = e.target; sugT = setTimeout(() => x.isConnected && suggest(x), 120); } }); $('list').addEventListener('focusin', e => { if (e.target.dataset.f) suggest(e.target); });
$('list').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; e.preventDefault(); e.stopPropagation(); clearTimeout(sugT); const x = b.closest('label').querySelector('input'); x.value = b.dataset.v; b.parentNode.replaceChildren(); x.dispatchEvent(new Event('input', { bubbles: true })); clearTimeout(sugT); x.dispatchEvent(new Event('change', { bubbles: true })); }, true);
// 把 i 并进 t，只留一条。空白互相补，写得不同的在卡片上说明；电脑上已有的那条下次上传时一起并掉
function fuseIn(B, t, i) {
  unfill(i); unfill(t); for (const g of FIELDS) { if (!t[g] && i[g]) { t[g] = i[g]; if (i.edited[g]) t.edited[g] = true; } else if (i[g] && key(t[g]) !== key(i[g]) && g !== 'phone' && g !== 'pharmacy') t.conflict[g] = i[g]; }
  t.photos = [...new Set([...t.photos, ...i.photos])].sort((a, b) => a - b); t.rx = [...new Set([...t.rx, ...i.rx])]; t.stores = [...new Set([...t.stores, ...i.stores])]; t.src.push(...i.src); t.how ||= i.how; t.raw ||= i.raw; t.also = [...new Set([...(t.also || []), ...(i.also || []), i.uid].filter(Boolean))];
  i.name = ''; sync(i); if (i.uid) pend[i.uid] = { uid: i.uid, drop: true }; B.items = B.items.filter(x => x !== i); if (open === i.id) open = t.id; fill(t); sync(t);
}
function fuse(t, i) { fuseIn(S, t, i); save(); draw(); }
// 拍重了的提示：已合并的说明一下；像同一种但内容不同的，由人点一下决定
const FN = { name: '药名', strength: '规格', form: '剂型', dose: '用量', frequency: '频次', route: '途径' }, full1 = i => ['name', 'strength', 'form', 'dose', 'frequency', 'route'].filter(f => i[f] && !i.auto?.[f]).length + Object.keys(i.edited).length * 2;
function dups() {
  const D = S.items.filter(i => again(i, S.segs).length), P = suspects(S.items, S.apart), n = i => `${i.name} ${i.strength}`.trim(); $('dup').hidden = !D.length && !P.length;
  $('dup').innerHTML = P.map(([a, b, f]) => `<div class="w"><b>可能拍重了：${esc(a.name)}</b>${[a, b].map((x, q) => `<br>${q + 1}. ${esc([n(x), x.dose, x.frequency].filter(Boolean).join('，'))}（${x.photos.length ? '照片 ' + x.photos.join('、') : '手工添加'}）`).join('')}<br>${f.length ? '不同的地方：' + f.map(x => FN[x]).join('、') : '其中一条内容不全'}<div class="act"><button data-one="${a.id}-${b.id}">是同一种，留一条</button><button data-two="${a.id}-${b.id}">是两种，都保留</button></div></div>`).join('') + (D.length ? `<p class="dupok">已自动去重，各保留一条：${D.map(i => `${esc(n(i))}（照片 ${i.photos.join('、')}）`).join('；')}</p>` : '');
}
$('dup').onclick = e => { const b = e.target.closest('button'); if (!b) return; const [x, y] = (b.dataset.one || b.dataset.two).split('-').map(Number), p = by(x), q = by(y); if (!p || !q) return draw(); if (b.dataset.two) { (S.apart ??= {})[[x, y].sort((m, n) => m - n).join('-')] = 1; save(); draw(); } else full1(q) > full1(p) ? fuse(q, p) : fuse(p, q); };
$('list').addEventListener('change', e => {
  const c = e.target.closest('.d'), i = by(c.dataset.id), f = e.target.dataset.f; if (f) { if (f === 'strength') fill(i); if (['name', 'strength', 'form'].includes(f)) { sync(i); if (f === 'name' && i.raw) { S.fix = S.fix.filter(x => x[0] !== i.raw); if (i.raw !== key(i.name)) S.fix.push([i.raw, i.name]); } libs(); } save(); c.querySelector('button').innerHTML = head(i); return; }
  if ('merge' in e.target.dataset && e.target.value) fuse(by(e.target.value), i);
});
$('list').onclick = e => {
  const o = e.target.closest('[data-open]'); if (o) { open = open === +o.dataset.open ? 0 : +o.dataset.open; list(); return; } const c = e.target.closest('.d'), i = c && by(c.dataset.id); if (!i) return;
  if ('del' in e.target.dataset) { dropMed(i); save(); draw(); }
  if ('split' in e.target.dataset) { const at = S.items.indexOf(i), a = []; i.src.forEach((s, n) => { const t = []; const x = addEntry(t, s, i.photos[Math.min(n, i.photos.length - 1)], () => ({ id: ++S.n })); x.solo = true; fill(x); a.push(x); }); i.name = ''; sync(i); S.items.splice(at, 1, ...a); a.forEach(sync); open = 0; save(); draw(); }
};
$('add').onclick = () => { const i = { id: ++S.n, rx: [], photos: [], src: [], edited: {}, conflict: {}, stores: [], how: '', raw: '', note: '' }; FIELDS.forEach(f => i[f] = ''); S.items.push(i); open = i.id; save(); draw(); $(`e-${i.id}-name`).focus(); };
let sureAt = 0; $('new').onclick = () => { if (!full(cur)) return say('这位病人还没有内容。'); if (Date.now() - sureAt > 6000) { sureAt = Date.now(); $('new').textContent = '确定清空？再点一次'; setTimeout(() => $('new').textContent = '清空这位病人的内容', 6000); return; } sureAt = 0; $('new').textContent = '清空这位病人的内容'; wipe(cur); view = open = 0; say('已清空。药库保留。'); draw(); };
$('rep').onclick = () => { const ok = S.stat.filter(s => s.ms); copy(['Iris 手机试验结果', navigator.userAgent, `照片 ${S.stat.length} 张，药 ${S.items.length} 种，平均每张 ${ok.length ? (ok.reduce((a, s) => a + s.ms, 0) / ok.length / 1000).toFixed(1) : '-'} 秒`, ...S.stat.map(s => `第${s.id}张 ${s.err ? '失败 ' + s.err : `${(s.ms / 1000).toFixed(1)}秒 ${s.w}x${s.h} ${s.lines}行 ${s.n}种药 转${s.turned}度`}`), '药品（星号是手工改过的）：', ...S.items.map(i => FIELDS.slice(0, 7).map(f => (i.edited[f] ? '*' : '') + (i[f] || '空')).join(' | ')), '改过的药名：' + (S.fix.map(x => x.join(' → ')).join('；') || '无')].join('\n'), 'msg'); };
for (const [a, b] of [['t1', 'home'], ['t2', 'v2']]) $(a).onclick = () => { for (const [x, y] of [['t1', 'home'], ['t2', 'v2']]) { $(x).setAttribute('aria-selected', x === a); $(y).hidden = y !== b; } libs(); };
let qT = 0; $('q').oninput = () => { clearTimeout(qT); qT = setTimeout(libs, 120); };
$('exp').onclick = () => copy(JSON.stringify(lib), 'msg2');
// ---- 上传到电脑：手机屏幕给电脑看，前置摄像头同时看电脑屏幕 ----
let L = null; const lm = t => $('lmsg').textContent = t;
function unlink() { if (!L) return; if (L.pack && !L.ok) { const m = L; m.ok = true; notSent(m, '传到一半关掉了'); } L.stop?.(); L.stream?.getTracks().forEach(t => t.stop()); L.pc?.close(); L = null; }
async function eye(me, facing) { me.stop?.(); me.stream?.getTracks().forEach(t => t.stop()); const s = await IrisLink.camera(facing); if (L !== me) { s.getTracks().forEach(t => t.stop()); return; } me.stream = s; me.facing = facing; const back = facing !== 'user'; $('lvid').classList.toggle('back', back); $('lcam').textContent = back ? '换前置摄像头' : '换后置摄像头'; $('lvid').srcObject = s; $('lvid').hidden = false; await $('lvid').play().catch(() => {}); }
const look = me => { me.stop = IrisLink.watch($('lvid'), async t => { const a = IrisLink.unpack(t); if (!a || a.type !== 'answer' || L !== me) return false; try { await me.pc.setRemoteDescription(a); lm('看到电脑了，正在连接…'); return true; } catch { return false; } }); };
// 要上传的：所有还没上传的病人；当前打开的病人即使传过也再传一次
const picked = () => [...new Set([...waiting(), ...(cur && full(cur) ? [cur] : [])])];
$('sync').onclick = $('sync2').onclick = async () => {
  unlink(); const me = L = {}; $('link').hidden = false; $('lqr').replaceChildren(); $('lcam').hidden = true; $('lvid').hidden = true; $('lcode').hidden = true; $('lsave').hidden = true; const some = picked().length > 0; $('lfile').hidden = !some;
  if (busy || queue.length) { $('lfile').hidden = true; return lm('还有照片在识别，请等它完成再上传。'); }
  if (window.top !== window) return lm(some ? '在 Claude 里打开的这个页面不能直接连电脑。请点“存成文件”，把文件传到电脑，再在 Iris 的“从手机接收”里导入。' : '在 Claude 里打开的这个页面不能直接连电脑。拍照以后，可以在这里存成文件。');
  lm('正在打开摄像头…');
  try {
    await eye(me, get('iris.face', 'environment')); if (L !== me) return; me.pc = new RTCPeerConnection(); const ch = me.pc.createDataChannel('iris'); IrisLink.receive(ch, (n, b) => { if (n === 'reply') me.got?.(b); else { lm(b.message || '同步出错，请再试一次'); me.lost?.(b); } }); ch.onopen = () => push(me, ch).catch(e => { if (me.ok) return; notSent(me, '传到一半断开了'); me.ok = true; lm(`${/[\u4e00-\u9fff]/.test(e.message || '') ? e.message : '连接断开了'}。${me.okd?.size ? '已经传好的不用再传，' : ''}再点一次上传会接着传。内容都还在手机上。`); }); ch.onclose = () => me.lost?.(Error('连接断开了'));
    me.pc.onconnectionstatechange = () => { if (L === me && me.pc.connectionState === 'failed') lm('没有连上。请确认手机和电脑在同一个 Wi-Fi，或让电脑连手机热点，然后关闭再试。'); };
    const t = await IrisLink.local(me.pc, await me.pc.createOffer()); window.__irisOffer = t; IrisLink.draw($('lqr'), t); me.tip = () => lm(me.facing === 'user' ? '在电脑的 Iris 点“从手机接收”，再把手机屏幕对着电脑摄像头。电脑出现二维码后，手机不用动，会自己看到。' : '① 在电脑的 Iris 点“从手机接收”，把手机屏幕上的二维码给电脑摄像头看。\n② 电脑出现二维码后，把手机翻过来，用后置摄像头对准它。'); me.tip(); $('lcam').hidden = false; look(me);
  } catch (e) { if (L === me) lm(e.message); }
};
// 打包：说明 + 照片。need 是电脑说还没有的照片；不给就全部带上（存成文件时）。revs 记下打包时的版本，之后又改过的仍算待上传
async function pack(ns = picked(), need = null, more = false) {
  const parts = [], revs = {}, snap = {}, pts = []; for (const [i, n] of ns.entries()) {
    const B = bt(n), p = people[n]; B.items.forEach(i => i.uid ||= uid()); revs[n] = B.rev; const ph = await sums(n); for (const { no, sha } of ph) if (!need || need.includes(sha)) parts.push({ name: `p${i + 1}_photo_${no}.jpg`, blob: sh(n).get(no).blob });
    const sg = signMeta(B.sign), pdf = sg && (await SG.load(n)).pdf; if (pdf) parts.push({ name: `p${i + 1}_sign.pdf`, blob: pdf });
    snap[n] = JSON.parse(JSON.stringify({ items: B.items.map(i => [i.uid, Object.fromEntries(FIELDS.map(f => [f, i[f] || ''])), i.photos]), info: B.info || {}, form: B.form || { s: {} }, date: B.date || today(), nm: (B.delMed || []).length, np: (B.delPh || []).length }));
    pts.push({ id: p.id, name: p.name || '', dob: p.dob || '', date: B.date || today(), dateWas: B.dateUp || '', photos: ph, delPhotos: B.delPh || [], delMed: B.delMed || [], info: { ...(B.info || {}), kw: lines(B.info?.kw) }, infoWas: B.infoUp ? { ...B.infoUp, kw: lines(B.infoUp.kw) } : {}, ...(pdf ? { sign: sg } : {}), form: B.form || {}, formWas: B.formUp || {}, items: B.items.map(i => ({ uid: i.uid, ...Object.fromEntries(FIELDS.map(f => [f, i[f] || ''])), photos: i.photos, photosWas: i.upP || [], stores: i.stores, auto: Object.keys(i.auto || {}), apart: Object.keys(B.apart || {}).map(k => k.split('-').map(Number)).filter(p => p.includes(i.id)).map(p => B.items.find(x => x.id === p[p[0] === i.id ? 1 : 0])?.uid).filter(Boolean), was: i.up || {}, also: i.also || [], note: [i.note, ...Object.entries(i.conflict).filter(([f]) => !i.edited[f]).map(([f, v]) => `${LBL[f]}另一张照片是 ${v}`)].filter(Boolean).join('；') })) }); store(n); }
  const man = { v: 2, more, rx: rx.f ? rx.v : '', seen: more ? [] : Object.values(pend), patients: pts }; return { parts: [{ name: 'manifest.json', blob: new Blob([JSON.stringify(man)]) }, ...parts], revs, snap, seen: JSON.stringify(more ? {} : pend) };
}
// 每张照片的指纹：电脑用它认出已经收过的照片
async function sums(n) { const o = []; for (const [no, s] of sh(n)) if (s.jpg) { if (!s.sha) { s.sha = await IrisLink.sha(s.blob); idb.put(n + '/' + no, s); } o.push({ no, sha: s.sha }); } return o; }
const sentNow = (n, rev, how) => { const B = bt(n); B.fail = ''; const t = new Date().toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); if (how === 'file') B.fileAt = t; else { B.sentRev = rev; B.how = how; B.sent = t; B.sentAt = Date.now(); B.fileAt = ''; } store(n); }, notSent = (me, why) => { for (const n in me.pack?.revs || {}) if (!me.okd?.has(n)) { bt(n).fail = why; store(n); } draw(); };
// 先问电脑缺哪些照片，再一位一位地传；每位传完电脑回复“收到”才传下一位，断了也只需补没传成的
const ask = (me, ch, name, body, wait = 0) => new Promise((ok, no) => { const t = wait && setTimeout(() => no(Error('电脑没有回应。请把电脑上的 Iris 也更新到最新版')), wait); me.got = b => { clearTimeout(t); b.text().then(x => ok(JSON.parse(x))); }; me.lost = no; IrisLink.send(ch, name, new Blob([body])).catch(no); });
async function push(me, ch) {
  me.stop?.(); me.stream?.getTracks().forEach(t => t.stop()); $('lvid').hidden = true; $('lcam').hidden = true; $('lfile').hidden = true; $('lqr').replaceChildren(); const ns = picked(); me.okd = new Set(); me.pack = { revs: Object.fromEntries(ns.map(n => [n, 0])) }; lm('已连上，正在核对电脑上已有的照片…');
  const plan = []; for (const n of ns) { const B = bt(n); B.items.forEach(i => i.uid ||= uid()); plan.push({ id: people[n].id, date: B.date || today(), uids: B.items.map(i => i.uid).concat((B.delMed || []).map(x => x.uid)), shas: (await sums(n)).map(x => x.sha) }); }
  const a = await ask(me, ch, 'plan', JSON.stringify(plan), 20000); if (!a.ok) { me.ok = true; notSent(me, a.msg); return lm('电脑没有存成：' + a.msg + '。内容都还在手机上。'); } const say1 = []; let bad = 0;
  for (const [k, n] of ns.entries()) {
    const K = await pack([n], a.need[k] || [], true), tot = K.parts.filter(p => /photo/.test(p.name)).length, sg = K.parts.some(p => /_sign\.pdf$/.test(p.name)), who = `${people[n].id}（第 ${k + 1} 位，共 ${ns.length} 位）`; let c = 0; for (const p of K.parts) { lm(!/photo/.test(p.name) ? `正在传 ${who}…` : `正在传 ${who}：新照片 ${++c}/${tot}`); await IrisLink.send(ch, p.name, p.blob); }
    lm(`${who}：等电脑保存…`); const r = await ask(me, ch, 'end', ''); if (!r.ok) { bad++; bt(n).fail = r.msg; store(n); say1.push(`${people[n].id}：没有存。${r.msg}`); me.okd.add(n); continue; } const x = r.patients[0]; me.okd.add(n); say1.push(r.msg); if (!x?.ok || sg && !x.sign) { bad++; bt(n).fail = x?.ok ? '签字页没有存进电脑，请把电脑上的 Iris 更新到第 25 版' : x?.msg || '有照片没有存成'; store(n); } else landed(n, K);
  }
  const K = await pack([], []); for (const p of K.parts) await IrisLink.send(ch, p.name, p.blob); const r = await ask(me, ch, 'end', ''); me.ok = true; if (!r.ok) return lm(r.msg); full2(r, K); lm([ns.length ? `上传完成：${ns.length - bad} 位病人${bad ? `，另有 ${bad} 位没有存` : ''}。` : '', ...say1, '手机药库和病人名单已更新。'].filter(Boolean).join('\n'));
}
// 电脑确认收到：记下这次传了什么，下次只比较变化
function landed(n, K) { const B = bt(n), w = K.snap[n], m = new Map(w.items.map(([u, f, p]) => [u, [f, p]])); B.infoUp = w.info; B.formUp = w.form; B.dateUp = w.date; for (const i of B.items) if (m.has(i.uid)) { [i.up, i.upP] = m.get(i.uid); } B.delMed = (B.delMed || []).slice(w.nm); B.delPh = (B.delPh || []).slice(w.np); sentNow(n, K.revs[n], 'link'); }
function full2(r, K) {
  if (r.pref) { pref = { ...pref, ...r.pref }; put('iris.pref1', pref); } if (Array.isArray(r.roster)) { const o = people; people = {}; for (const p of r.roster) { const n = nid(p.id); if (n) people[n] = { id: p.id, name: p.name || o[n]?.name || '', dob: p.dob || o[n]?.dob || '', wk: !!p.wk, ...(p.ap ? { ap: p.ap } : {}), ...(p.nt ? { nt: p.nt } : {}), ...(p.cs ? { cs: p.cs } : {}), ...(p.sg ? { sg: p.sg } : {}), ...(p.fi ? { fi: true } : {}) }; } for (const n in o) if (!people[n] && (o[n].mine || full(n) || bt(n).sign?.got?.length)) people[n] = o[n]; put('iris.pts1', people); }
  lib = r.lib || {}; if (r.rx?.v && r.rx.d) { rx = r.rx; setOfficial(rx.d); setExtra(rx); put('iris.rx1', rx); } const sent = JSON.parse(K.seen); for (const k in sent) if (JSON.stringify(pend[k]) === JSON.stringify(sent[k])) delete pend[k]; for (const n in people) if (bt(n).items.length) { for (const i of bt(n).items) i.lib = Object.hasOwn(lib, key(i.name)) ? key(i.name) : ''; store(n); }
  put('iris.libat', new Date().toLocaleString('zh-CN', { hour12: false })); keep(); draw();
}
// ---- 备用：存成加密文件 ----
$('lfile').onclick = async () => { unlink(); $('lvid').hidden = true; $('lcam').hidden = true; $('lqr').replaceChildren(); $('lfile').hidden = true; lm('正在打包…'); try { const k = await pack(), code = IrisLink.newCode(), blob = await IrisLink.seal(k.parts, code), name = `iris_${today()}_${new Date().toTimeString().slice(0, 5).replace(':', '')}.json`; $('lsave').hidden = false; $('lcode').hidden = false; $('lcode').textContent = code; lm(`文件准备好了（${(blob.size / 1e6).toFixed(1)} MB）。请先记下这个密码，电脑导入时要填，关掉就看不到了。`);
    $('lsave').onclick = async () => { try { const f = new File([blob], name, { type: 'application/json' }); if (window.top !== window) { const d = await window.claude?.use?.('downloads'); if (!d) throw Error('这里不能存文件，请用浏览器打开这个页面再试'); await d.save({ filename: name, data: blob }); } else if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
        for (const n in k.revs) sentNow(n, k.revs[n], 'file'); draw(); lm('已保存。把文件传到电脑，在 Iris 点“从手机接收”→“导入手机存的文件”，填上面的密码。'); } catch (e) { lm(e.name === 'AbortError' || e.code === 'declined' ? '没有保存。可以再点一次。' : '没有存成：' + (e.message || '请再试一次')); } }; } catch (e) { lm(e.message); $('lfile').hidden = false; } };
$('lcam').onclick = async () => { const me = L; if (!me) return; const f = me.facing === 'user' ? 'environment' : 'user'; try { await eye(me, f); if (L !== me) return; look(me); put('iris.face', f); me.tip?.(); } catch (e) { lm(e.message); } };
$('lclose').onclick = () => { unlink(); $('link').hidden = true; };
$('lcode').onclick = () => copy($('lcode').textContent, 'lmsg');
if (window.top === window && 'serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').then(r => { r.update().catch(() => {}); document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); }); }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; const quiet = $('camv').hidden && !L && !busy && !/INPUT|SELECT/.test(document.activeElement?.tagName || ''); if (quiet) location.reload(); else $('upd').hidden = false; }); }
$('updb').onclick = () => location.reload();
// 启动：取回存着的照片；没识别完的接着识别；已上传满 7 天的自动清掉
(async () => {
  try { localStorage.removeItem('iris.s1'); navigator.storage?.persist?.(); } catch { } const c = get('iris.cur1', ''); const tb = get('iris.tab', 's3'); if (tb !== 's3') $(tb)?.click(); go(people[c] ? c : ''); boot(); // 先能用，再慢慢取回旧照片；取的时候也可以换病人、可以拍
  await idb.open(); openOk(); const back = {}; for (const k of await idb.keys() || []) { const [n, no] = split(k); if (isNaN(no) || !people[n] || gone.has(n) || sh(n).has(no)) continue; const r = await idb.get(k); if (!r?.blob || gone.has(n) || sh(n).has(no)) continue; (back[n] ??= []).push(no); { const s = { ...r, url: '' }; if (r.jpg && r.small === undefined) s.old = true; seturl(s); setth(s); sh(n).set(no, s); } if (!r.ok && !r.err) queue.push(k); }
  for (const n in back) { const m = sh(n), a = [...m].sort((x, y) => x[0] - y[0]); m.clear(); for (const [no, s] of a) m.set(no, s); }
  loading = false; for (const n in people) { const b = bt(n); if (n !== cur && uploaded(b) && b.sentAt && Date.now() - b.sentAt > 7 * 864e5) wipe(n); else if ((b.eng || 0) < ENG && sh(n).size) rescan(n); } // 新版识别更准：旧照片自动重读一次，手工改过的保留
  draw(); next();
})();
