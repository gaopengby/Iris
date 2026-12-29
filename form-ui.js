// 评估表界面：手机和电脑共用。数据：{ s: { 栏目: { st: same|wnl|set, v: {字段: 值}, note } } }。没点过的默认“和上次一样”，但会标明是默认、没有问过；“每次都要问”的不设默认
import { FORM } from './form-data.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 序号：按询问顺序从头排到尾；生命体征排在“身体”的第一个
export const NUM = {}; { let n = 0; for (const [g, , ids] of FORM.groups) { if (g === 'body') NUM.vital = ++n; for (const id of ids) NUM[id] = ++n; } }
export const SEC = Object.fromEntries(FORM.sections.map(s => [s.id, s])), GROUPS = FORM.groups, val = (F, id) => { const x = F?.s?.[id] || { st: '', v: {}, note: '' }; return SEC[id]?.today && x.st === 'same' ? { ...x, st: '' } : x; }, inGroup = g => GROUPS.find(q => q[0] === g)[2].map(id => SEC[id]);
// 必须当面问的：每次都问的，或前面的回答触发的（跌倒过，就要评跌倒风险）
export const must = (F, id) => !!SEC[id].today || !!SEC[id].must && has(F, SEC[id].must) === true;
// 流感疫苗的年月：MM/YYYY、UNK/YYYY、UNK/UNK。打字时顺手补斜杠
export const myOk = t => /^((0[1-9]|1[0-2]|UNK)\/20\d\d|UNK\/UNK)$/.test(String(t || '').trim().toUpperCase()), myFix = t => { let s = String(t || '').toUpperCase().replace(/[^0-9A-Z/]/g, ''); const m = s.match(/^(\d{1,2})\/?(20\d\d)$/) || s.match(/^(UNK)\/?(20\d\d|UNK)$/); return m ? (m[1] === 'UNK' ? m[1] : m[1].padStart(2, '0')) + '/' + m[2] : s; };
const season = (d = new Date()) => { const y = d.getFullYear(), m = d.getMonth() + 1; return m >= 7 ? y : y - 1; }; // 流感季从 7 月算起
export const mySay = (t, d = new Date()) => { if (!t) return ''; if (!myOk(t)) return '写成 11/2026、UNK/2026 或 UNK/UNK'; const [m, y] = t.split('/'), k = +y * 12 + +m, now = d.getFullYear() * 12 + d.getMonth() + 1; return y === 'UNK' ? '' : +y > d.getFullYear() || m !== 'UNK' && k > now ? '这个日期还没到，请核对' : +y < season(d) || m !== 'UNK' && k < season(d) * 12 + 7 ? '这不是本季打的，请核对' : ''; };
const myPick = (d = new Date()) => { const y = d.getFullYear(), o = [], s = season(d); for (let k = y * 12 + d.getMonth(); k >= s * 12 + 7 && o.length < 5; k--) o.unshift(`${String(k % 12 + 1).padStart(2, '0')}/${Math.floor(k / 12)}`); return [...o, ...[...new Set([y, s])].map(q => `UNK/${q}`), 'UNK/UNK']; };
const arr = x => Array.isArray(x) ? x : x ? [x] : [], fld = (s, f) => s.fields.find(x => x.id === f), shown = (f, v) => !f.when || arr(f.when[1]).some(q => arr(v[f.when[0]]).includes(q));
// 某一栏某个选项：true 有，false 明确没有，null 不知道（没问，或沿用上次）
function has(F, [s, f, o]) { const x = val(F, s); if (x.st === 'wnl') return false; if (x.st !== 'set') return null; const [a, b] = o.split(':'), y = x.v[f]; if (b) return (y || {})[a] === b; return arr(y).includes(o); }
// 同一件事只问一次：由别的栏目、年龄和药品数量得出的选项
export function autos(F, ctx = {}) {
  const A = {}, add = (s, f, o) => ((A[s] ??= {})[f] ??= new Set()).add(o); for (const l of FORM.links) if (has(F, l.a)) add(...l.b);
  if (ctx.age > 65) add('fall', 'v', 'age65'); if (ctx.meds >= 4) { add('fall', 'v', 'poly'); add('nutri', 'v', 'rx'); } return A;
}
const off = (x, f, o) => arr(x.v._off).includes(f + '.' + o);
// 选中的内容，加上自动得出的（自己关掉的不算）
export function chosen(F, s, f, A) { const x = val(F, s), ao = arr(val(F, 'ao').v.v)[0], own = arr(x.v[f]).filter(o => o !== '_none' && !(ao && (s === 'mental' && f === 'v' || s === 'limit8' && f === 'mental') && (ao === 'a_o_x3' ? o === 'disoriented' : o === 'orientedx3' || o === 'oriented'))); // 定向力以 A&O 为准，两处不会打架
  return [...new Set([...own, ...[...(A[s]?.[f] || [])].filter(o => !off(x, f, o))])]; }
export function score(F, id, A) { const s = SEC[id]; if (!s.score || val(F, id).st !== 'set') return null; const f = s.fields[0], c = chosen(F, id, f.id, A), n = f.opts.reduce((t, o) => t + (c.includes(o[0]) ? o[3] : 0), 0), r = s.score.find(q => n >= q[0] && n <= q[1]); return { n, zh: r[3], en: r[2] }; }
// 这一栏还差什么。空数组表示完成
export function lacks(F, id, A) {
  const s = SEC[id], x = val(F, id); if (x.st === 'same' || x.st === 'wnl') return []; if (x.st !== 'set') return must(F, id) ? ['还没问'] : []; const L = []; let any = false;
  for (const f of s.fields) { const y = x.v[f.id], n = f.label || s.title, c = f.type === 'multi' ? chosen(F, id, f.id, A).length || arr(y).length : 0; if (c || (typeof y === 'string' ? y.trim() : y && Object.keys(y).length)) any = true; if (f.noq || s.noq || f.opt || !shown(f, x.v)) continue; if (f.type === 'my') { if (!myOk(y)) L.push('哪年哪月打的'); continue; }
    if (f.type === 'one' && !y || f.zero && !c) L.push(f.zero ? '选项' : n); else if (f.type === 'num' && !+y) L.push(n); else if (f.type === 'grid' || f.type === 'sp') { const k = f.rows.filter(r => !(y || {})[r[0]]).length; if (k) L.push(`还有 ${k} 项`); } }
  if (!any && !(x.note || '').trim()) return ['还没选']; return L;
}
export function progress(F, ctx) { const A = autos(F, ctx), R = {}; for (const s of FORM.sections) { const r = R[s.group] ??= { n: 0, ok: 0, asked: 0, left: [] }; r.n++; if (val(F, s.id).st) r.asked++; if (lacks(F, s.id, A).length) r.left.push(s); else r.ok++; } for (const k in R) R[k].left.sort((a, b) => NUM[a.id] - NUM[b.id]); return R; }
export const touched = F => Object.values(F?.s || {}).some(x => x.st || x.note);
const oz = (f, o) => (f.opts || f.rows || f.cols).find(q => q[0] === o)?.[2] || o;
export function brief(F, id, A = {}) { // 一句话说明这一栏的内容
  const s = SEC[id], x = val(F, id); if (x.st === 'same') return '和上次一样'; const L = []; if (x.st === 'wnl') L.push('正常'); if (x.st === 'set') for (const f of s.fields) { const y = x.v[f.id]; if (!shown(f, x.v)) continue;
    if (f.type === 'multi') { const c = chosen(F, id, f.id, A); if (c.length) L.push((f.label && !f.zero ? f.label + '：' : '') + c.map(o => oz(f, o)).join('、')); else if (arr(y).includes('_none')) L.push('都没有'); } else if (f.type === 'one') { if (y) L.push((f.label ? f.label + '：' : '') + oz(f, y)); } else if (f.type === 'grid') { for (const c of f.cols) { const r = f.rows.filter(q => (y || {})[q[0]] === c[0]); if (r.length) L.push(`${c[2]}：${r.map(q => q[2]).join('、')}`); } } else if (f.type === 'sp') { const u = f.rows.filter(q => (y || {})[q[0]] === 'UP'); L.push(u.length ? '不合格：' + u.map(q => q[2]).join('、') : '全部合格'); } else if (f.type === 'tasks') { const n = Object.keys(y || {}).length; if (n) L.push(`${n} 项任务`); } else if (y) L.push(f.type === 'my' ? y : `${f.label} ${y}`); }
  if (x.note) L.push(x.note); return L.join('；');
}
// 下次访视时能看到的“上次内容”：这次选“和上次一样”的，沿用更早那次的
export function carry(last, F) { const s = { ...(last?.s || {}) }; for (const [k, x] of Object.entries(F?.s || {})) if (x.st === 'set' || x.st === 'wnl') s[k] = JSON.parse(JSON.stringify(x)); return { s }; }
const CSS = `.fm-g{display:flex;gap:8px;overflow-x:auto;padding:12px 0 8px}.fm-g button{flex:none;font-weight:600}.fm button{min-height:44px;border:1px solid var(--line,#cfc6ba);background:var(--bg,#fff);color:var(--ink,#222);border-radius:10px;padding:8px 14px;font:inherit;cursor:pointer}.fm button[aria-pressed=true],.fm button[aria-selected=true]{background:var(--top,#0a4f52);color:#fff;border-color:var(--top,#0a4f52)}
.fm-s{border-top:1px solid var(--line,#ddd);padding:14px 0}.fm-s h3{font-size:18px;line-height:1.3;margin:0 0 8px;font-weight:650}.fm-r{display:flex;flex-wrap:wrap;gap:8px}.fm .fm-st button{flex:1 1 90px;padding:8px 4px;white-space:nowrap}.fm a{color:var(--act,#b85c08)}.fm-n{display:inline-grid;place-items:center;min-width:28px;height:28px;padding:0 6px;border-radius:14px;background:var(--top,#0a4f52);color:#fff;font-size:15px;margin-right:8px}.fm button.dft{background:var(--soft,#eef5f5);color:var(--ink,#222);border:2px solid var(--top,#0a4f52)}.fm-m{color:var(--mut,#666);font-size:14px;margin:8px 0 0}.fm-w{display:block;font-size:14px;color:var(--warn,#8f3205);background:var(--wbg,#fff0e6);border-radius:8px;padding:6px 10px;margin-top:8px}
.fm-f{margin-top:12px}.fm-f>b,.fm-f label{display:block;font-size:14px;font-weight:600;color:var(--mut,#555);margin-bottom:6px}.fm input,.fm textarea{width:100%;min-height:44px;font-size:16px;font-weight:400;border:1px solid var(--line,#cfc6ba);border-radius:8px;background:var(--bg,#fff);color:var(--ink,#222);padding:8px 10px;font-family:inherit}.fm-gr{display:grid;grid-template-columns:minmax(72px,1fr) auto;gap:6px 10px;align-items:center}.fm-gr .fm-r{flex-wrap:nowrap;gap:4px}.fm-gr .fm-r button{padding:8px 9px;font-size:14px}.fm-gr input{grid-column:1/-1}.fm small{font-size:12px}.fm-sc{font-weight:650;margin-top:12px}`;
// el 放在哪里；o: { get, set(栏目, 值), last(), ctx(), locked(), extra(组) }
export function mountForm(el, o) {
  if (!document.getElementById('fm-css')) { const c = document.createElement('style'); c.id = 'fm-css'; c.textContent = CSS; document.head.append(c); } el.classList.add('fm'); let down = false, wait = 0, g = GROUPS[0][0], mode = ['A', 'D']; el.addEventListener('pointerleave', () => { down = false; });
  const btn = (t, d, on) => `<button type="button" ${Object.entries(d).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} aria-pressed="${!!on}">${t}</button>`;
  function field(s, f, x, A, F) {
    if (!shown(f, x.v)) return ''; const y = x.v[f.id], id = `fm-${s.id}-${f.id}`, d = { s: s.id, f: f.id }, lab = f.label ? `<b>${esc(f.label)}</b>` : '';
    if (f.type === 'multi') { const c = chosen(F, s.id, f.id, A), au = A[s.id]?.[f.id] || new Set(); return `<div class="fm-f">${lab}<div class="fm-r">${f.opts.map(q => btn(esc(s.id === 'fall' && q[0] === 'falls' && val(o.get(), 'recent').v.falls === 'no' ? '半年以前跌倒过' : q[2]) + (au.has(q[0]) && !arr(y).includes(q[0]) ? ' <small>自动</small>' : ''), { ...d, o: q[0] }, c.includes(q[0]))).join('')}${f.zero ? btn('都没有', { ...d, o: '_none' }, !c.length && arr(y).includes('_none')) : ''}</div></div>`; }
    if (f.type === 'my') { const w = mySay(y); return `<div class="fm-f">${lab}<div class="fm-r" style="margin-bottom:8px">${myPick().map(q => btn(q, { ...d, my: q }, y === q)).join('')}</div><input id="${id}" data-s="${s.id}" data-t="${f.id}" data-my autocomplete="off" autocapitalize="characters" aria-label="${esc(f.label)}" placeholder="MM/YYYY" value="${esc(y)}">${w ? `<span class="fm-w">${w}</span>` : ''}</div>`; }
    if (f.type === 'one') return `<div class="fm-f">${lab}<div class="fm-r">${f.opts.map(q => btn(esc(q[2]), { ...d, o: q[0] }, y === q[0])).join('')}</div></div>`;
    if (f.type === 'grid') return `<div class="fm-f"><div class="fm-r" style="margin-bottom:8px">${btn('没点的都是“自己做”', { ...d, all: f.cols[0][0] })}</div><div class="fm-gr">${f.rows.map(r => `<span>${esc(r[2])}</span><div class="fm-r" role="group" aria-label="${esc(r[2])}">${f.cols.map(c => btn(esc(c[2]), { ...d, r: r[0], o: c[0] }, (y || {})[r[0]] === c[0])).join('')}</div>`).join('')}</div></div>`;
    if (f.type === 'sp') return `<div class="fm-f"><div class="fm-r" style="margin-bottom:8px">${btn('没点的都合格（SP）', { ...d, all: 'SP' })}</div><div class="fm-gr">${f.rows.map(r => `<span>${esc(r[2])}</span><div class="fm-r" role="group" aria-label="${esc(r[2])}">${['SP', 'UP'].map(c => btn(c, { ...d, r: r[0], o: c }, (y || {})[r[0]] === c)).join('')}</div>${(y || {})[r[0]] === 'UP' ? `<input id="${id}-${r[0]}" data-s="${s.id}" data-t="${r[0]}_c" aria-label="${esc(r[2])} 说明" placeholder="说明" value="${esc(x.v[r[0] + '_c'])}">` : ''}`).join('')}</div></div>`;
    if (f.type === 'tasks') return `<div class="fm-f">${lab}<div class="fm-r">${btn('协助', { m: 'A' }, mode[0] === 'A')}${btn('代做', { m: 'D' }, mode[0] === 'D')}${btn('每天', { n: 'D' }, mode[1] === 'D')}${btn('需要时', { n: 'AN' }, mode[1] === 'AN')}</div><div class="fm-r" style="margin-top:10px">${f.opts.map(q => { const z = (y || {})[q[0]]; return btn(esc(q[2]) + (z ? ` <small>${z[0] === 'A' ? '协助' : '代做'}·${z.slice(2) === 'D' ? '每天' : '需要时'}</small>` : ''), { ...d, k: q[0] }, z); }).join('')}</div></div>`;
    return `<div class="fm-f"><label for="${id}">${esc(f.label)}</label><input id="${id}" data-s="${s.id}" data-t="${f.id}" ${f.type === 'num' ? 'inputmode="decimal"' : ''} autocomplete="off" value="${esc(y)}"></div>`;
  }
  function section(s, F, A) {
    const wait1 = !s.today && must(F, s.id) && !val(F, s.id).st; if (wait1) F = pre(F, s.id); const x = wait1 ? { ...val(F, s.id), st: '' } : val(F, s.id), L = o.last?.(), old = L?.s?.[s.id] ? brief(L, s.id) : '', st = s.today ? '' : `<div class="fm-r fm-st">${btn(x.st === 'same' ? '和上次一样 ✓' : '和上次一样', { s: s.id, st: 'same' }, x.st === 'same' || !x.st && !wait1).replace('<button', x.st || wait1 ? '<button' : '<button class="dft"')}${s.wnl ? btn('正常', { s: s.id, st: 'wnl' }, x.st === 'wnl') : ''}${btn(wait1 ? '评好了，就这些' : '有变化', { s: s.id, st: 'set' }, x.st === 'set')}</div>`, open = s.today || wait1 || x.st === 'set', miss = lacks(F, s.id, A), sc = score(F, s.id, A);
    const tip = [...new Set(FORM.hints.filter(h => h.b === s.id && has(F, h.a)).map(h => h.t))], ch = x.st !== 'set' && !s.today ? FORM.links.filter(l => l.b[0] === s.id && has(F, l.a) !== null && has(F, l.a)).length || Object.keys(A[s.id] || {}).length : 0;
    return `<div class="fm-s" id="fm-s-${s.id}"><h3><span class="fm-n">${NUM[s.id]}</span>${esc(s.title)}${s.today ? ' <small class="fm-m">每次都要问</small>' : ''}</h3>${wait1 ? `<span class="fm-w" style="margin:0 0 10px">近半年跌倒过，请接着评跌倒风险。${L?.s?.[s.id]?.st === 'set' ? '下面带出了上次的选择和别处已知的情况，增减后' : '下面只带出了别处已知的情况，请逐项看，选完'}按“评好了，就这些”。</span>` : ''}${st}${old && (!s.today || !x.st) ? `<p class="fm-m">上次：${esc(old)}</p>` : ''}${open ? s.fields.map(f => field(s, f, x, A, F)).join('') : ''}${s.note && (open || x.st === 'wnl') ? `<div class="fm-f"><label for="fm-${s.id}-note">备注</label><input id="fm-${s.id}-note" data-s="${s.id}" data-t="_note" autocomplete="off" value="${esc(x.note)}"></div>` : ''}${s.id === 'mental' && x.st !== 'set' && arr(val(F, 'ao').v.v)[0] ? `<p class="fm-m">已按 A&amp;O 联动：${arr(val(F, 'ao').v.v)[0] === 'a_o_x3' ? '勾“定向力正常”' : arr(val(F, 'ao').v.v)[0] === 'a_o_x2' ? '“定向力正常”和“定向障碍”都不勾' : '勾“定向障碍”'}</p>` : ''}${sc ? `<p class="fm-sc" aria-live="polite">总分 ${sc.n}，${sc.zh}${wait1 ? '（还没确认）' : ''}</p>` : ''}${tip.length ? `<span class="fm-w">提示：${tip.map(esc).join('；')}。</span>` : ''}${ch && !wait1 && (x.st === 'same' || !x.st) && s.score ? '<span class="fm-w">别处选的内容会影响这里的评分，看是否要点“有变化”重新评。</span>' : ''}${x.st && miss.length ? `<p class="fm-m">${miss[0] === '还没选' ? '还没选内容' : '还差：' + miss.map(esc).join('、')}</p>` : ''}</div>`;
  }
  const left_ = (k, P) => P[k].left.length + (o.more?.(k) || 0);
  // 跌倒过、还没评：先把上次的选择摆出来，点“评好了”才算数
  const pre = (F, id) => { const q = o.last?.()?.s?.[id], x = val(F, id); return { ...F, s: { ...F.s, [id]: { ...x, st: 'set', v: q?.st === 'set' ? JSON.parse(JSON.stringify(q.v)) : {} } } }; };
  function draw() {
    clearTimeout(wait);
    const F = o.get(), A = autos(F, o.ctx?.()), P = progress(F, o.ctx?.()), a = document.activeElement?.id, p = document.activeElement?.selectionStart, sx = el.querySelector('.fm-g')?.scrollLeft || 0, left = P[g].left;
    el.innerHTML = `<div class="fm-g" role="tablist">${GROUPS.map(([k, n]) => `<button type="button" role="tab" data-g="${k}" aria-selected="${k === g}">${n}${left_(k, P) ? ` 剩${left_(k, P)}` : ' ✓'}</button>`).join('')}</div><p class="fm-m" role="status" style="margin:0 0 10px">${left.length ? `一定要问：${left.map(s => `<a href="#" data-j="${s.id}">${NUM[s.id]} ${esc(s.title)}</a>`).join('、')}。` : '必问的都问完了。'}其余默认“和上次一样”，问到有变化再点。</p>${o.extra?.(g) || ''}${inGroup(g).map(s => section(s, F, A)).join('')}`;
    o.after?.(el); if (o.locked?.()) el.querySelectorAll('.fm-s button,.fm-s input').forEach(b => b.disabled = true); el.querySelector('.fm-g').scrollLeft = sx; if (a?.startsWith('fm-') && el.contains(document.getElementById(a))) { const e = document.getElementById(a); e.focus({ preventScroll: true }); try { e.setSelectionRange(p, p); } catch { } }
  }
  const put = (id, f) => { let F0 = o.get(); const w1 = !SEC[id].today && must(F0, id) && !val(F0, id).st; if (w1) F0 = pre(F0, id); const x = JSON.parse(JSON.stringify(val(F0, id))); if (w1) x.st = ''; f(x, w1); if (SEC[id].today) x.st = lacks({ s: { [id]: { ...x, st: 'set' } } }, id, {})[0] === '还没选' ? '' : 'set'; o.set(id, x); };
  el.addEventListener('click', e => {
    const j = e.target.closest('[data-j]'); if (j) { e.preventDefault(); el.querySelector('#fm-s-' + j.dataset.j)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
    const b = e.target.closest('button'); if (!b || !el.contains(b) || b.disabled) return; const d = b.dataset; if (d.g) { g = d.g; draw(); return; } if (d.m) mode[0] = d.m; else if (d.n) mode[1] = d.n;
    else if (d.st) put(d.s, (x, w1) => { const was = x.st; x.st = was === d.st ? '' : d.st; if (x.st === 'set' && !w1 && !Object.keys(x.v).length) { const q = o.last?.()?.s?.[d.s]; if (q?.st === 'set') { x.v = JSON.parse(JSON.stringify(q.v)); x.note ||= q.note || ''; } } if (x.st === 'wnl' || x.st === 'same') x.v = {}; if (x.st === 'same') x.note = ''; });
    else if (d.my) put(d.s, x => { x.v[d.f] = x.v[d.f] === d.my ? '' : d.my; });
    else if (d.s) { const s = SEC[d.s], f = fld(s, d.f), A = autos(o.get(), o.ctx?.());
      // 精神状态里点“定向力正常 / 定向障碍”，等于改 A&O
      if (d.s === 'mental' && (d.o === 'orientedx3' || d.o === 'disoriented')) { const on = chosen(o.get(), 'mental', 'v', A).includes(d.o), now = arr(val(o.get(), 'ao').v.v)[0]; if (d.o === 'orientedx3' && !on) put('ao', x => { x.v = { v: 'a_o_x3' }; }); else if (now === 'a_o_x3') put('ao', x => { x.v = {}; }); }
      put(d.s, (x, w1) => { if (w1) x.st = 'set'; const v = x.v, y = v[d.f];
      if (d.all) { v[d.f] = { ...(y || {}) }; for (const r of f.rows) v[d.f][r[0]] ||= d.all; }
      else if (d.k) { v[d.f] = { ...(y || {}) }; const z = mode.join('-'); if (v[d.f][d.k] === z) delete v[d.f][d.k]; else v[d.f][d.k] = z; }
      else if (d.r) { v[d.f] = { ...(y || {}) }; if (v[d.f][d.r] === d.o) delete v[d.f][d.r]; else v[d.f][d.r] = d.o; }
      else if (f.type === 'one') v[d.f] = y === d.o ? '' : d.o;
      else { const key = d.f + '.' + d.o, on = chosen(w1 ? pre(o.get(), d.s) : o.get(), d.s, d.f, A).includes(d.o), isAuto = A[d.s]?.[d.f]?.has(d.o); let c = arr(y); if (d.o === '_none') { const had = c.includes('_none'); c = had ? [] : ['_none']; v._off = had ? [] : [...(A[d.s]?.[d.f] || [])].map(q => d.f + '.' + q); }
        else { c = c.filter(q => q !== '_none' && q !== d.o); if (on) { if (isAuto) v._off = [...new Set([...arr(v._off), key])]; } else { v._off = arr(v._off).filter(q => q !== key); c.push(d.o); if (d.s === 'mental') c = c.filter(q => !(d.o === 'disoriented' && q === 'orientedx3' || d.o === 'orientedx3' && q === 'disoriented')); } if (f.only && !on) c = d.o === f.only ? [d.o] : c.filter(q => q !== f.only); } v[d.f] = c; } }); }
    else return; draw();
  });
  el.addEventListener('input', e => { const d = e.target.dataset; if (!d.t) return; put(d.s, (x, w1) => { if (w1) x.st = 'set'; if (d.t === '_note') x.note = e.target.value; else x.v[d.t] = 'my' in d ? myFix(e.target.value) : e.target.value; }); }); el.addEventListener('change', e => { if (e.target.dataset.t || e.target.closest('[data-redraw]')) soon(); });
  // 手指还按着、或正在打字时先不重画，免得那一下点空、输入法被打断
  for (const [n, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) el.addEventListener(n, () => { down = v; });
  function soon() { clearTimeout(wait); wait = setTimeout(() => down || el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' ? soon() : draw(), 250); }
  return { draw, soon, go: k => { g = k; draw(); } };
}
