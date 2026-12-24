import { parsePhoto, addEntry, FIELDS, setOfficial, oddStrength } from './parser.js'; import { daily } from './dosing.js';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }; let nosave = false; const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { nosave = true; } };
let S = get('iris.s1', null) || { items: [], n: 0, ph: 0, stat: [], fix: [] }, lib = get('iris.lib1', {}), pend = get('iris.pend1', {}), undo = null, open = 0, view = 0, ready = false, busy = false; const shots = new Map(), queue = []; let rx = get('iris.rx1', { v: '', d: {} }); setOfficial(rx.d);
const LBL = { name: '药名', strength: '规格（每片含量）', form: '剂型', dose: '每次用量', frequency: '频次', route: '途径', prn: '需要时服用的原因', pharmacy: '药房', phone: '药房电话' };
const nice = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Hcl|Er|Xl|Xr|Sr|Dr|Ec|Hbr|Cr|Odt|Ir|Ds|La|Cd|Hct)\b/g, c => c.toUpperCase());
const key = s => String(s || '').toUpperCase().replace(/[^A-Z0-9\u4e00-\u9fff]+/g, ' ').trim(), save = () => { put('iris.s1', S); put('iris.lib1', lib); put('iris.pend1', pend); }, uid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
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
let W = null, main = null; const st = t => $('state').textContent = t;
function onmsg(m) {
  if (m.type === 'load') { const p = Math.min(99, Math.round(m.got / m.total * 100)); st(`正在下载识别程序 ${(m.got / 1e6).toFixed(0)} MB，共约 31 MB（只有第一次较慢）`); bar(p); }
  else if (m.type === 'start') st('正在启动识别程序…'); else if (m.type === 'ready') { ready = true; bar(0); st('已就绪。照片只在这台设备上识别，不上传。'); next(); }
  else if (m.type === 'dead') { if (W) { W = null; boot2(); } else st('识别程序启动失败：' + m.msg); }
  else if (m.type === 'step') bar(m.p * 100);
  else if (m.type === 'done' || m.type === 'fail') { const s = shots.get(m.id); busy = false; bar(0); if (m.type === 'done') { s.lines = m.lines; const es = parsePhoto(m.lines, lib); s.found = es.length; s.ok = true; es.forEach(e => { if (e.name) e.name = nice(e.name); sync(addEntry(S.items, e, m.id, () => ({ id: ++S.n }))); }); S.stat.push({ id: m.id, ms: m.ms, n: es.length, turned: m.turned, w: m.width, h: m.height, lines: m.lines.length }); } else { s.err = m.msg; S.stat.push({ id: m.id, err: m.msg }); } save(); draw(); next(); }
}
const bar = p => document.querySelector('#bar i').style.width = p + '%';
async function boot2() { try { main = await import('./worker.js'); await main.load(onmsg); } catch (e) { st('识别程序启动失败：' + e.message); } }
try { W = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }); W.onmessage = e => onmsg(e.data); W.onerror = () => { if (!ready) { W = null; boot2(); } }; } catch { boot2(); }
async function decode(f) {
  const url = URL.createObjectURL(f), im = new Image(); im.src = url; try { await im.decode(); } catch { throw Error('这张图片打不开'); }
  const k = Math.min(1, 2600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height); c.width = c.height = 0; return { buf: d.data.buffer, w: d.width, h: d.height };
}
function take(files) { for (const f of files) { const id = ++S.ph; shots.set(id, { file: f, url: URL.createObjectURL(f) }); queue.push(id); } save(); draw(); next(); }
async function next() {
  if (!ready || busy || !queue.length) return; busy = true; const id = queue.shift(), s = shots.get(id); s.run = true; strip();
  try { const d = { id, ...await decode(s.file) }; W ? W.postMessage(d, [d.buf]) : main.read(d, onmsg); } catch (e) { onmsg({ type: 'fail', id, msg: e.message }); }
}
// ---- 界面 ----
function strip() { $('strip').innerHTML = [...shots].map(([id, s]) => `<button data-see="${id}" aria-label="第 ${id} 张"><img src="${s.url}" alt=""><span>${s.err ? '失败' : s.ok ? s.found + ' 种药' : s.run ? '识别中' : '排队'}</span></button>`).join(''); }
function see() { const s = shots.get(view); $('see').hidden = !s; if (!s) return; $('see').innerHTML = `<img src="${s.url}" alt="第 ${view} 张照片"><p class="mut">${s.err ? esc(s.err) : s.lines ? '手机读到的文字' : '还没识别完'}</p><pre>${esc((s.lines || []).map(l => l.t).join('\n'))}</pre><button data-see="${view}">收起</button>`; }
function warn(i) {
  const w = []; if (!i.name) w.push('没读到药名。请转到有药名的一面再拍，或点开填写。'); else if (i.how === 'fixed' && !i.edited.name) w.push(`药名按药名清单校正过，标签原文：${i.raw}`); else if (i.how === 'alias' && !i.edited.name) w.push(`标签读成“${i.raw}”，已按药库改正。`); else if (i.how === 'unsure' && !i.edited.name) w.push('药名像是读错了，也可能是容易混淆的药，没有自动改，请对照照片。'); else if (i.how === 'unknown' && !i.edited.name) w.push(rx.v ? '药库和官方药名库里都没有这个药，请看一眼拼写。' : '药库里没有这个药，请看一眼拼写。');
  if (i.name && oddStrength(i.name, i.strength)) w.push(`官方药名库里没有 ${i.strength} 这个规格，请对照标签。`);
  for (const f in i.conflict) if (!i.edited[f]) w.push(`${LBL[f]}在另一张照片里是“${i.conflict[f]}”。`); if (i.stores.length > 1) w.push(`两家药房都配了这种药，可能重复配药：${i.stores.join('、')}`); if (i.note?.startsWith('标签')) w.push(i.note + '。'); if (i.same) w.push(`第 ${i.same} 张只看到相同的用法，按同一瓶处理。`); return w;
}
const head = i => { const d = daily(i), sg = [i.dose, i.frequency, i.route].filter(Boolean).join('，'); return `<b>${esc(i.name || '药名未读到')} ${esc(i.strength)} <span style="font-weight:400">${esc(nice(i.form))}</span></b><span>${esc(sg) || '用法未读到'}${i.prn ? '（' + esc(i.prn) + '）' : ''}${i.note && !i.note.startsWith('标签') ? '，' + esc(i.note) : ''}</span><br>${d.value ? `<em>每日总量 ${esc(d.value)}${d.kind === 'est' ? ' 估算' : ''}</em><br>` : d.kind === 'nondaily' ? '<span class="mut">不是每天用药</span><br>' : ''}<span class="mut">${esc([i.pharmacy, i.photos.length ? '照片 ' + i.photos.join('、') : '手工添加'].filter(Boolean).join('　'))}</span>${warn(i).map(x => `<span class="w">${esc(x)}</span>`).join('')}`; };
function list() {
  $('cnt').textContent = S.items.length ? `共 ${S.items.length} 种药` : '还没有药品'; $('tip').hidden = S.items.length > 0;
  $('list').innerHTML = S.items.map(i => `<div class="d" data-id="${i.id}"><button data-open="${i.id}" aria-expanded="${open === i.id}">${head(i)}</button>${open === i.id ? `<div class="f">${FIELDS.map(f => `<label class="${f === 'name' ? 'full' : ''}">${LBL[f]}<input id="e-${i.id}-${f}" data-f="${f}" value="${esc(i[f])}" autocomplete="off"${f === 'name' ? ' list="names"' : ''}></label>`).join('')}</div><div class="act">${S.items.length > 1 ? `<select id="m-${i.id}" data-merge aria-label="合并到另一条" style="min-height:44px;border:1px solid var(--line);border-radius:10px;background:var(--bg);max-width:100%"><option value="">和另一条合并…</option>${S.items.filter(x => x !== i).map(x => `<option value="${x.id}">${esc(x.name || '药名未读到')} ${esc(x.strength)}</option>`).join('')}</select>` : ''}${i.src.length > 1 ? '<button data-split>拆开成几条</button>' : ''}<button data-del>删除</button><button data-open="${i.id}">完成</button></div>` : ''}</div>`).join('') + `<datalist id="names">${Object.values(lib).filter(d => d.trusted).map(d => `<option value="${esc(d.name)}">`).join('')}</datalist>`;
}
function libs() { const q = key($('q').value), L = Object.entries(lib).filter(([k]) => k.includes(q)).sort((a, b) => a[0] < b[0] ? -1 : 1); $('libt').textContent = get('iris.libat', '') ? '上次和电脑同步：' + get('iris.libat', '') : '还没有和电脑同步过。'; if (rx.v) $('libt').textContent += `；美国官方药名库 ${rx.v.slice(0, 4)} 年 ${+rx.v.slice(4)} 月版，${Object.keys(rx.d).length} 个药名`; $('libn').textContent = Object.keys(lib).length || ''; $('lib').innerHTML = L.length ? L.map(([k, d]) => `<div class="d" style="display:flex;gap:10px;align-items:start;justify-content:space-between"><div><b>${esc(d.name)}</b><span class="mut">${esc([...d.strengths, ...d.forms.map(nice)].join('，'))}${d.strengths.length ? '；' : ''}遇到 ${+d.count} 瓶${d.trusted ? '' : '；拼写待核对'}</span>${d.aliases.length ? `<br><span class="mut">会自动改对：${esc(d.aliases.join('，'))}</span>` : ''}</div></div>`).join('') : '<p class="mut" style="padding:12px 0">这里还没有药。拍过的药会自动出现。</p>'; }
function draw() { const a = document.activeElement, id = a?.id, p = a?.selectionStart; strip(); see(); list(); libs(); if (id?.startsWith('e-') && $(id)) { $(id).focus({ preventScroll: true }); try { $(id).setSelectionRange(p, p); } catch { } } if (nosave) $('msg').textContent = '这个浏览器不允许保存，关掉页面后记录会丢失。请不要用无痕模式。'; }
const say = (t, b = 'msg') => { $(b).textContent = t; }, by = id => S.items.find(i => i.id === +id);
async function copy(t, b, box) { try { await navigator.clipboard.writeText(t); say('已复制，可以直接粘贴给 Claude 或发给自己。', b); } catch { const x = document.createElement('textarea'); x.value = t; x.style.width = '100%'; x.rows = 6; $(b).replaceChildren('浏览器不让自动复制，请长按下面的文字全选复制。', x); } }
for (const f of ['f1', 'f2']) $(f).addEventListener('change', e => { take([...e.target.files]); e.target.value = ''; });
$('strip').onclick = $('see').onclick = e => { const b = e.target.closest('[data-see]'); if (b) { view = view === +b.dataset.see ? 0 : +b.dataset.see; see(); } };
$('list').addEventListener('input', e => { const f = e.target.dataset.f; if (!f) return; const c = e.target.closest('.d'), i = by(c.dataset.id); i[f] = e.target.value; i.edited[f] = true; if (f === 'pharmacy' && i.stores.length < 2) i.stores = i.pharmacy ? [i.pharmacy] : []; put('iris.s1', S); c.querySelector('button').innerHTML = head(i); });
$('list').addEventListener('change', e => {
  const c = e.target.closest('.d'), i = by(c.dataset.id), f = e.target.dataset.f; if (f) { if (['name', 'strength', 'form'].includes(f)) { sync(i); if (f === 'name' && i.raw) { S.fix = S.fix.filter(x => x[0] !== i.raw); if (i.raw !== key(i.name)) S.fix.push([i.raw, i.name]); } libs(); } save(); c.querySelector('button').innerHTML = head(i); return; }
  if ('merge' in e.target.dataset && e.target.value) { const t = by(e.target.value); for (const g of FIELDS) { if (!t[g] && i[g]) t[g] = i[g]; else if (i[g] && key(t[g]) !== key(i[g]) && g !== 'phone' && g !== 'pharmacy') t.conflict[g] = i[g]; } t.photos = [...new Set([...t.photos, ...i.photos])]; t.rx = [...new Set([...t.rx, ...i.rx])]; t.stores = [...new Set([...t.stores, ...i.stores])]; t.src.push(...i.src); t.how ||= i.how; t.raw ||= i.raw; i.name = ''; sync(i); S.items = S.items.filter(x => x !== i); sync(t); open = t.id; save(); draw(); }
});
$('list').onclick = e => {
  const o = e.target.closest('[data-open]'); if (o) { open = open === +o.dataset.open ? 0 : +o.dataset.open; list(); return; } const c = e.target.closest('.d'), i = c && by(c.dataset.id); if (!i) return;
  if ('del' in e.target.dataset) { i.name = ''; sync(i); S.items = S.items.filter(x => x !== i); open = 0; save(); draw(); }
  if ('split' in e.target.dataset) { const at = S.items.indexOf(i), a = []; i.src.forEach((s, n) => { const t = []; const x = addEntry(t, s, i.photos[Math.min(n, i.photos.length - 1)], () => ({ id: ++S.n })); x.solo = true; a.push(x); }); i.name = ''; sync(i); S.items.splice(at, 1, ...a); a.forEach(sync); open = 0; save(); draw(); }
};
$('add').onclick = () => { const i = { id: ++S.n, rx: [], photos: [], src: [], edited: {}, conflict: {}, stores: [], how: '', raw: '', note: '' }; FIELDS.forEach(f => i[f] = ''); S.items.push(i); open = i.id; save(); draw(); $(`e-${i.id}-name`).focus(); };
$('new').onclick = () => { if (busy || queue.length) return say('还有照片在识别，请等它完成。'); if (!S.items.length && !shots.size) return; undo = { S, shots: [...shots] }; S = { items: [], n: S.n, ph: 0, stat: [], fix: [] }; shots.clear(); view = open = 0; $('undo').hidden = false; say('已清空。药库保留。'); save(); draw(); };
$('undo').onclick = () => { if (busy || queue.length || shots.size || S.items.length) return say('新的一批已经开始，不能撤销了。'); S = undo.S; undo.shots.forEach(([a, b]) => shots.set(a, b)); $('undo').hidden = true; say(''); save(); draw(); };
$('rep').onclick = () => { const ok = S.stat.filter(s => s.ms); copy(['Iris 手机试验结果', navigator.userAgent, `照片 ${S.stat.length} 张，药 ${S.items.length} 种，平均每张 ${ok.length ? (ok.reduce((a, s) => a + s.ms, 0) / ok.length / 1000).toFixed(1) : '-'} 秒`, ...S.stat.map(s => `第${s.id}张 ${s.err ? '失败 ' + s.err : `${(s.ms / 1000).toFixed(1)}秒 ${s.w}x${s.h} ${s.lines}行 ${s.n}种药 转${s.turned}度`}`), '药品（星号是手工改过的）：', ...S.items.map(i => FIELDS.slice(0, 7).map(f => (i.edited[f] ? '*' : '') + (i[f] || '空')).join(' | ')), '改过的药名：' + (S.fix.map(x => x.join(' → ')).join('；') || '无')].join('\n'), 'msg'); };
for (const [a, b] of [['t1', 'v1'], ['t2', 'v2']]) $(a).onclick = () => { for (const [x, y] of [['t1', 'v1'], ['t2', 'v2']]) { $(x).setAttribute('aria-selected', x === a); $(y).hidden = y !== b; } libs(); };
$('q').oninput = libs;
$('exp').onclick = () => copy(JSON.stringify(lib), 'msg2');
// ---- 同步到电脑：手机屏幕给电脑看，前置摄像头同时看电脑屏幕 ----
let L = null; const lm = t => $('lmsg').textContent = t;
function unlink() { if (!L) return; L.stop?.(); L.stream?.getTracks().forEach(t => t.stop()); L.pc?.close(); L = null; }
async function eye(me, facing) { me.stop?.(); me.stream?.getTracks().forEach(t => t.stop()); const s = await IrisLink.camera(facing); if (L !== me) { s.getTracks().forEach(t => t.stop()); return; } me.stream = s; me.facing = facing; $('lvid').srcObject = s; $('lvid').hidden = false; await $('lvid').play().catch(() => {}); }
const look = me => { me.stop = IrisLink.watch($('lvid'), async t => { const a = IrisLink.unpack(t); if (!a || a.type !== 'answer' || L !== me) return false; try { await me.pc.setRemoteDescription(a); lm('看到电脑了，正在连接…'); return true; } catch { return false; } }); };
async function jpg(s) { if (s.jpg) return s.jpg; const d = await decode(s.file), c = document.createElement('canvas'); c.width = d.w; c.height = d.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d.buf), d.w, d.h), 0, 0); s.jpg = await new Promise(r => c.toBlob(r, 'image/jpeg', .88)); c.width = 0; return s.jpg; }
$('sync').onclick = async () => {
  if (busy || queue.length) return say('还有照片在识别，请等它完成再同步。'); if (window.top !== window) return say('这个试验网址不允许手机直接连电脑。请用您自己的 Iris 网址打开，再同步。');
  unlink(); const me = L = {}; $('link').hidden = false; $('lqr').replaceChildren(); $('lcam').hidden = true; lm('正在打开摄像头…');
  try {
    await eye(me, 'user'); if (L !== me) return; me.pc = new RTCPeerConnection(); const ch = me.pc.createDataChannel('iris'); IrisLink.receive(ch, (n, b) => n === 'reply' ? reply(me, b) : lm(b.message || '同步出错，请再试一次')); ch.onopen = () => push(me, ch).catch(e => lm(e.message)); ch.onclose = () => { if (L === me && !me.ok) lm('连接断开了，请关闭后再试一次。内容都还在手机上。'); };
    me.pc.onconnectionstatechange = () => { if (L === me && me.pc.connectionState === 'failed') lm('没有连上。请确认手机和电脑在同一个 Wi-Fi，或让电脑连手机热点，然后关闭再试。'); };
    const t = await IrisLink.local(me.pc, await me.pc.createOffer()); window.__irisOffer = t; IrisLink.draw($('lqr'), t); lm('在电脑的 Iris 点“从手机同步”，再把手机屏幕对着电脑摄像头。电脑出现二维码后，手机会自己看到。'); $('lcam').hidden = false; look(me);
  } catch (e) { if (L === me) lm(e.message); }
};
async function push(me, ch) {
  me.stop?.(); me.stream?.getTracks().forEach(t => t.stop()); $('lvid').hidden = true; $('lcam').hidden = true; $('lqr').replaceChildren(); me.sent = JSON.stringify(pend); const ok = [...shots].filter(([, s]) => s.ok || s.err);
  const man = { v: 1, rx: rx.v, items: S.items.map(i => { i.uid ||= uid(); return { uid: i.uid, ...Object.fromEntries(FIELDS.map(f => [f, i[f] || ''])), photos: i.photos, stores: i.stores, note: [i.note, ...Object.entries(i.conflict).filter(([f]) => !i.edited[f]).map(([f, v]) => `${LBL[f]}另一张照片是 ${v}`)].filter(Boolean).join('；') }; }), seen: Object.values(pend) }; save();
  await IrisLink.send(ch, 'manifest.json', new Blob([JSON.stringify(man)])); let n = 0; for (const [id, s] of ok) { lm(`正在传第 ${++n} 张，共 ${ok.length} 张…`); let b; try { b = await jpg(s); } catch { continue; } await IrisLink.send(ch, `photo_${id}.jpg`, b); }
  lm('传完了，等电脑保存…'); await IrisLink.send(ch, 'end', new Blob([]));
}
async function reply(me, b) {
  const r = JSON.parse(await b.text()); me.ok = true; if (!r.ok) { lm('电脑没有存成：' + r.msg + '。内容都还在手机上。'); return; }
  lib = r.lib || {}; if (r.rx?.v && r.rx.d) { rx = r.rx; setOfficial(rx.d); put('iris.rx1', rx); } const sent = JSON.parse(me.sent); for (const k in sent) if (JSON.stringify(pend[k]) === JSON.stringify(sent[k])) delete pend[k]; for (const i of S.items) i.lib = Object.hasOwn(lib, key(i.name)) ? key(i.name) : ''; put('iris.libat', new Date().toLocaleString('zh-CN', { hour12: false })); save(); draw(); lm(r.msg + (r.stored ? '可以关闭，然后清空开始下一位。' : ''));
}
$('lcam').onclick = async () => { const me = L; if (!me) return; const f = me.facing === 'user' ? 'environment' : 'user'; try { await eye(me, f); if (L !== me) return; look(me); $('lcam').textContent = f === 'user' ? '换后置摄像头' : '换前置摄像头'; } catch (e) { lm(e.message); } };
$('lclose').onclick = () => { unlink(); $('link').hidden = true; };
S.items.forEach(i => { if (!i.uid) tellPc(i); }); save();
if (window.top === window && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
draw();
