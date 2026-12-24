// 把一张照片里的文字行整理成一瓶一瓶的药。只取标签上写着的内容，读不到就留空。
import { DRUGS, ALIKE } from './lexicon.js';
import { canonFreq, words, UNITS, AMT } from './dosing.js';
const SALT = 'HCL HYDROCHLORIDE SODIUM SOD POTASSIUM POT CALCIUM TARTRATE TART SUCCINATE SUCC BESYLATE MALEATE MESYLATE FUMARATE SULFATE HYDROBROMIDE HBR ACETATE CITRATE PHOSPHATE NITRATE MONONITRATE DINITRATE ER XR XL SR DR EC LA CR CD ODT IR DS HCT MEDOXOMIL CILEXETIL BITARTRATE DIPROPIONATE PROPIONATE FUROATE'.split(' ');
const FORMS = [['TABLET', /\b(TABLETS?|TABS?|TBL|CAPLETS?)\b/], ['CAPSULE', /\b(CAPSULES?|CAPS?|SOFTGELS?)\b/], ['SOLUTION', /\b(SOLUTION|SOLN|SOL)\b/], ['SUSPENSION', /\b(SUSPENSION|SUSP)\b/], ['SYRUP', /\bSYRUP\b/], ['INHALER', /\b(INHALER|HFA|INH)\b/], ['CREAM', /\b(CREAM|CRM)\b/], ['OINTMENT', /\b(OINTMENT|OINT)\b/], ['GEL', /\bGEL\b/], ['EYE DROPS', /\b(OPHTH\w*|EYE DROPS?)\b/], ['PATCH', /\b(PATCH(ES)?)\b/], ['PEN', /\b(PEN|KWIKPEN|FLEXPEN)\b/], ['VIAL', /\bVIAL\b/], ['POWDER', /\bPOWDER\b/], ['SUPPOSITORY', /\bSUPPOSITOR(Y|IES)\b/]];
const SIGW = 'TAKE GIVE INHALE INJECT APPLY INSTILL USE PLACE CHEW DISSOLVE SWALLOW TABLET TABLETS TAB TABS CAPSULE CAPSULES CAP CAPS CAPLET CAPLETS SOFTGEL SOFTGELS PILL PILLS PUFF PUFFS DROP DROPS SPRAY SPRAYS UNIT UNITS ML BY MOUTH ORALLY ONCE TWICE THREE FOUR FIVE SIX TWO ONE HALF TIMES TIME DAILY DAY DAYS A EVERY EACH MORNING EVENING NIGHT NIGHTLY BEDTIME AT IN THE AND WITH WITHOUT MEALS MEAL FOOD BREAKFAST LUNCH DINNER SUPPER HOURS HOUR AS NEEDED FOR PAIN BEFORE AFTER OTHER WEEK WEEKLY MONTH QAM QPM QHS BID TID QID PRN PO QD OR TO NOON UNDER TONGUE INTO EYE EYES EAR EARS NOSTRIL NOSTRILS NOSE SKIN AFFECTED AREA SUBCUTANEOUSLY EMPTY STOMACH OF WATER FULL GLASS DIRECTED FEVER COUGH ANXIETY SLEEP NAUSEA ALLERGIES ITCHING CONSTIPATION HEADACHE WHEEZING SHORTNESS BREATH CHEST LEFT RIGHT BOTH EVERYDAY'.split(' ');
const SIGSET = new Set(SIGW);
const lev = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return p[b.length]; };
// 数字里的 O/I/L 还原成 0/1
export function fixDigits(t) {
  return t.toUpperCase().replace(/[，]/g, ',').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[：]/g, ':')
    .replace(/\b[\dOIL|]+(?:[.,\/-][\dOIL|]+)*(?= ?(MG|MCG|ML|G|TAB|CAP|UNIT|HOUR|TIMES|PUFF|DROP|%))/g, m => /\d|^[IL|][O0]+$|^[O0]\./.test(m) || m === 'I' || m === 'L' ? m.replace(/O/g, '0').replace(/[IL|]/g, '1') : m)
    .replace(/\d[O]+(?=[\d\s.,]|$)|O(?=\d)/g, m => m.replace(/O/g, '0'));
}
// 粘在一起的用法文字按词拆开：TAKE1TABLETBYMOUTH → TAKE 1 TABLET BY MOUTH
export function unglue(t) {
  return t.replace(/([A-Z])(\d)/g, '$1 $2').replace(/(\d)([A-Z])/g, '$1 $2').split(/\s+/).map(w => {
    const c = w.replace(/[^A-Z]/g, ''); if (c !== w || w.length < 5 || SIGSET.has(w)) return w; const n = w.length, best = Array(n + 1).fill(null); best[0] = [];
    for (let i = 1; i <= n; i++) for (let j = 0; j < i; j++) if (best[j] && SIGSET.has(w.slice(j, i)) && (!best[i] || best[j].length + 1 < best[i].length)) best[i] = [...best[j], w.slice(j, i)];
    if (best[n]) return best[n].join(' '); if (n > 5) { const near = SIGW.filter(k => k.length > 5 && lev(k, w) === 1); if (near.length === 1) return near[0]; } return w;
  }).join(' ').replace(/\s+/g, ' ').trim();
}
// 美国官方药名库（从电脑同步来）：名字 → 规格。去掉盐类名称的短名也能查到
let OFFI = new Map(), BYLEN = [];
const bare = k => { const w = k.split(' '); while (w.length > 1 && SALT.includes(w[w.length - 1])) w.pop(); return w.join(' '); };
export function setOfficial(d) { OFFI = new Map(Object.entries(d || {})); for (const [k, v] of [...OFFI]) { const b = bare(k); if (b.length > 3 && !OFFI.has(b)) OFFI.set(b, v); } BYLEN = []; for (const k of OFFI.keys()) if (k.length > 5) (BYLEN[k.length] ??= []).push(k); }
const known = w => DRUGS.includes(w) || OFFI.has(w);
const mg = s => { const m = String(s).replace(/,/g, '').match(/^\s*(\d*\.?\d+)\s*(mcg|mg|gm?)\s*$/i); return m ? m[1] * ({ mcg: 1e-3, mg: 1 }[m[2].toLowerCase()] || 1e3) : NaN; };
// 官方清单里没有这个规格（可能把 50 读成 500）。只对单一成分、普通单位判断
export function oddStrength(name, strength) { const k = String(name).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(), v = mg(strength), o = (OFFI.get(k) ?? OFFI.get(bare(k)) ?? '').split('|').filter(Boolean).map(mg); return !!o.length && !isNaN(v) && !o.some(isNaN) && !o.some(x => Math.abs(x - v) < 1e-9 * Math.max(1, v)); }
const letters = s => s.toUpperCase().replace(/[^A-Z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim();
// 查药名。返回 {name, how: exact|alias|fixed|unsure|unknown, raw}
export function lookup(raw, lib = {}) {
  let t = letters(raw).replace(/([A-Z])0([A-Z])/g, '$1O$2').replace(/\b0(?=[A-Z]{3})/g, 'O'); for (const s of SALT) if (s.length > 3 || s === 'HCL' || s === 'HBR') t = t.replace(new RegExp(`([A-Z]{4,})${s}\\b`), (m, a) => [...DRUGS, ...SALT].includes(m) ? m : a + ' ' + s);
  const ws = t.split(' '), tail = []; while (ws.length > 1 && SALT.includes(ws[ws.length - 1])) tail.unshift(ws.pop()); const base = ws.join(' ');
  const flat = s => s.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  // 标签本来就是一个正确药名时，不按记住的写法改成别的药
  for (const k in lib) if ((lib[k].aliases || []).some(a => flat(a) === flat(t)) && (!known(flat(base)) || letters(lib[k].name).split(' ').includes(base.split(' ')[0]))) return { name: lib[k].name.toUpperCase(), how: 'alias', raw: t };
  const own = Object.values(lib).filter(d => d.trusted || d.count > 1).map(d => letters(d.name)), names = [...new Set([...own, ...DRUGS])], full = b => ({ name: [b, ...(own.includes(b) && b.split(' ').some(w => SALT.includes(w)) ? [] : tail)].join(' ') });
  if (own.includes(t)) return { name: t, how: 'exact', raw: t }; if (names.includes(base)) return { ...full(base), how: 'exact', raw: t };
  if (OFFI.has(flat(t))) return { name: t, how: 'exact', raw: t, weak: true }; if (OFFI.has(flat(base)) && base.length > 3) return { name: t, how: 'exact', raw: t, weak: true };
  // 复方：逐个成分查
  if (/[-\/]| AND /.test(raw.toUpperCase())) { const ps = raw.toUpperCase().split(/\s*[-\/]\s*| AND /).map(p => p.trim()).filter(Boolean); if (ps.length > 1 && ps.every(p => known(p.split(' ')[0]) || p.length > 2 && DRUGS.some(d => d.startsWith(p)))) return { name: ps.join('-'), how: 'exact', raw: t }; }
  const inside = DRUGS.filter(d => d.length > 4 && new RegExp(`(^| )${d}( |$)`).test(t)).sort((a, b) => b.length - a.length)[0]; if (inside) return { name: inside + (tail.length ? ' ' + tail.join(' ') : ''), how: 'exact', raw: t };
  const key = base.replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B'), near0 = []; for (let i = Math.max(0, key.length - 3); i <= key.length + 3; i++) if (BYLEN[i] && key.length > 5) near0.push(...BYLEN[i]);
  const sc = [...new Set([...names, ...near0])].map(n => [Math.abs(n.length - key.length) > 3 ? 99 : lev(key, n), n]).sort((a, b) => a[0] - b[0]), [d, n] = sc[0], lim = n.length < 6 ? 0 : n.length < 9 ? 1 : n.length < 13 ? 2 : 3;
  if (d <= lim && key.length > 4) { const alike = ALIKE.find(g => g.some(x => n.includes(x))), near = alike && alike.some(x => !n.includes(x) && lev(key, x) - d < 2); if ((sc[1][0] - d >= 2 || d === 1 && sc[1][0] > 2) && !near) return { ...full(n), how: 'fixed', raw: t, weak: !names.includes(n) }; return { name: t, how: 'unsure', raw: t }; }
  return { name: t, how: 'unknown', raw: t };
}
const STR = /(\d[\d,]*(?:\.\d+)?(?:\s?(?:MG|MCG))?(?:\s?[-\/]\s?\d+(?:\.\d+)?)?)\s?(MG|MCG|GM?|UNITS?|IU|%|MEQ)(?![A-Z])(\s?\/\s?\d*(?:\.\d+)?\s?ML)?/;
const VERB = /^(\W|\d\W)*(TAKE|GIVE|INHALE|INJECT|APPLY|INSTILL|USE|PLACE|CHEW|DISSOLVE|SWALLOW)\b/;
const NOT = /\b(QTY|REFILL|EACH|CONTAINS?|WARNING|DO NOT|DATE|FILLED|DISCARD|EXP|MFR|NDC|LOT|DR|PRESCRIBER|PATIENT|DOB|STREET|AVE|COUNT|FICTIONAL|MAXIMUM|DAILY|MOUTH|ONLY|SUITE|ROAD|INC|LLC|FEDERAL LAW)\b/;
const RX = /\bR ?X? ?(?:#|NO\.?|NUMBER|NUM|:)+ ?:? ?([A-Z]{0,5}-?\d[\d-]{3,})/;
function cluster(L) {
  if (!L.length) return []; const an = L.filter(l => l.w > l.h * 3).map(l => l.a).sort((a, b) => a - b), A = an.length ? an[an.length >> 1] : 0, c = Math.cos(A), s = Math.sin(A);
  const P = L.map(l => { const x = l.cx * c + l.cy * s, y = -l.cx * s + l.cy * c; return { t: l.t, s: l.s, x, y, x0: x - l.w / 2, x1: x + l.w / 2, y0: y - l.h / 2, y1: y + l.h / 2, h: l.h }; }), par = P.map((_, i) => i), f = i => { while (par[i] !== i) i = par[i]; return i; };
  P.forEach((a, i) => P.forEach((b, j) => { if (j <= i) return; const ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), gap = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1); if (ov > .4 * Math.min(a.x1 - a.x0, b.x1 - b.x0) && gap < 1.5 * Math.max(a.h, b.h)) par[f(i)] = f(j); }));
  const G = {}; P.forEach((p, i) => (G[f(i)] ??= []).push(p)); let out = [];
  for (const g of Object.values(G)) { // 一堆文字里有两个处方号 → 是两瓶
    const r = g.filter(p => RX.test(p.t)), ids = new Set(r.map(p => p.t.match(RX)[1])); if (ids.size < 2) { out.push(g); continue; }
    const horiz = Math.max(...r.map(p => p.x)) - Math.min(...r.map(p => p.x)) > Math.max(...r.map(p => p.y)) - Math.min(...r.map(p => p.y)), S = r.map(() => []);
    if (horiz) for (const p of g) { let b = 0; r.forEach((q, i) => { if (Math.abs(q.x - p.x) < Math.abs(r[b].x - p.x)) b = i; }); S[b].push(p); }
    else { r.sort((a, b) => a.y - b.y); const gs = g.slice().sort((a, b) => a.y - b.y), cut = r.slice(1).map((q, i) => { let best = q.y0, w = -1; for (let k = 1; k < gs.length; k++) if (gs[k].y <= q.y && gs[k - 1].y >= r[i].y) { const d = gs[k].y0 - gs[k - 1].y1; if (d > w) { w = d; best = (gs[k].y + gs[k - 1].y) / 2; } } return best; }); for (const p of g) S[cut.filter(c => p.y > c).length].push(p); }
    out.push(...S.filter(x => x.length));
  }
  return out.map(g => g.sort((a, b) => Math.abs(a.y - b.y) < .5 * Math.min(a.h, b.h) ? a.x - b.x : a.y - b.y));
}
export function parseSig(raw) {
  const o = { dose: '', frequency: '', route: '', prn: '', note: '' }, up = unglue(raw), s = words(up.replace(/\([^)]*\)/g, ' ').replace(/\b[\d.,]+ ?(MG|MCG) TOTAL\b/g, ' ')).replace(/(\d) and (a )?(1\/2|1\/4|3\/4)/g, '$1 $3').replace(/(\d)-(1\/2|1\/4|3\/4)\b/g, '$1 $2'); if (!s) return o;
  o.route = /by mouth|orally|\bpo\b/.test(s) ? 'oral' : /under (the |your )?tongue|sublingual/.test(s) ? 'sublingual' : /\binhale|puff/.test(s) ? 'inhalation' : /\beyes?\b/.test(s) ? 'ophthalmic' : /\bears?\b/.test(s) ? 'otic' : /nostril|\bnose\b|nasal/.test(s) ? 'nasal' : /subcutaneous|under the skin|\bsubq\b/.test(s) ? 'subcutaneous' : /\bapply\b.*(skin|area|topical)|topically/.test(s) ? 'topical' : '';
  let c = canonFreq(s); const pr = c.match(/as needed(?: for ([a-z ,\/]+))?/); if (pr) { o.prn = (pr[1] || '').trim(); }
  const F = '(?:\\d(?:-\\d)? times daily|every \\d+(?:-\\d+)? hours|every other day|every \\d+ days|\\d times (?:a|per) week|weekly|every morning and (?:every evening|at bedtime)|every morning|every evening|at bedtime|at noon|daily)', A = `${AMT}(?: ?(?:-|to|or) ?${AMT})? ?(?:${UNITS})\\b`;
  const sp = c.match(new RegExp(`(${A}) (?:by mouth )?(every morning|every evening|at bedtime|at noon)((?:,? (?:and )?(?:take )?${A} (?:by mouth )?(?:every morning|every evening|at bedtime|at noon))+)`));
  if (sp) o.frequency = sp[0].replace(/by mouth |take /g, '');
  else { const all = c.match(new RegExp(A, 'g')) || [], fr = c.match(new RegExp(F, 'g')) || [], uf = [...new Set(fr)];
    if (all.length === 1 || all.length > 1 && new Set(all).size === 1) o.dose = all[0]; else if (all.length > 1) o.note = '标签写了多个用量，请看照片填写';
    const spec = uf.filter(x => x !== 'daily'); const pick = spec.length ? spec : uf; const td = /^(every (morning|evening)|at (bedtime|noon))$/;
    if (pick.length === 1) o.frequency = pick[0]; else if (pick.length === 2 && pick.every(x => td.test(x)) && /( and |,|&)/.test(c)) o.frequency = pick.join(' and '); else if (pick.length > 1) o.note = '标签写了多个频次，请看照片填写';
    if (pr) o.frequency = (o.frequency + ' as needed').trim(); }
  if (!o.note) { const n = c.match(/(with|without|before|after) (meals?|food|breakfast|lunch|dinner|supper)( and (dinner|supper|bedtime))?|on (an )?empty stomach|as directed/); if (n) o.note = n[0]; }
  return o;
}
function readBottle(g, lib) {
  const L = g.map(p => ({ ...p, u: fixDigits(p.t) })), o = { name: '', how: '', raw: '', strength: '', form: '', dose: '', frequency: '', route: '', prn: '', note: '', pharmacy: '', phone: '', rx: '', sig: '' }, used = new Set();
  L.forEach((l, i) => { const t = l.u, r = t.match(RX); if (r && !o.rx) { o.rx = r[1]; used.add(i); }
    if (!o.pharmacy && /PHARMAC|\bCVS\b|WALGREENS|RITE ?AID|DUANE|WALMART|COSTCO|APOTHECARY|\bDRUGS\b/.test(t)) { o.pharmacy = l.t.replace(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}.*|\d{3}-\d{4}.*/, '').trim(); used.add(i); }
    const ph = t.match(/(?<!\d)\(?\d{3}\)?[-. ]?\d{3}[-. ]\d{4}(?!\d)|(?<!\d)\d{3}-\d{4}(?!\d)/); if (ph && !o.phone && !/NDC|RX/.test(t)) o.phone = ph[0]; });
  // 用法：从 TAKE 等动词开始，往下连续取用法行
  const v = L.findIndex((l, i) => !used.has(i) && VERB.test(unglue(l.u)) && !/DO NOT/.test(l.u)); if (v >= 0) { const s = [L[v].u]; used.add(v); for (let i = v + 1; i < L.length; i++) { const w = unglue(L[i].u).replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean), k = w.filter(x => SIGSET.has(x) || /^\d/.test(x)).length; if (w.length && k / w.length >= .6 && !/QTY|REFILL|\bMG\b.*(TAB|CAP)/.test(L[i].u) && w.some(x => SIGSET.has(x))) { s.push(L[i].u); used.add(i); } else if (s.length > 4 || k / (w.length || 1) < .3) break; } o.sig = unglue(s.join(' ')); Object.assign(o, parseSig(o.sig)); }
  // 药名：药库里有的优先，其次“名字+规格”的写法
  let best = null; L.forEach((l, i) => { if (used.has(i)) return; const t = l.u.replace(/^\W+/, '').replace(/(GENERIC|SUBSTITUTE\w*) FOR.*$/, '').trim(), m = t.match(STR); let n = (m ? t.slice(0, m.index) : t.replace(FORMS[0][1], '').replace(FORMS[1][1], '')).replace(/[^A-Z0-9 \/-]/g, ' ').replace(/\b(ACTIVE INGREDIENT|PURPOSE|EXTRA STRENGTH|MAXIMUM STRENGTH)\b/g, '').trim(); if (n.replace(/[^A-Z]/g, '').length < 4 || /@/.test(t)) return;
    const k = lookup(n, lib); if ((k.how === 'unknown' || k.how === 'unsure' || k.weak) && (!m || NOT.test(n) || n.split(' ').length > 5)) return; const sc = ({ alias: 5, exact: 5, fixed: 4, unsure: 2, unknown: 1 })[k.how] + (m ? 2 : 0) + (m && m[0].length > 2 ? .5 : 0); if (!best || sc > best.sc) best = { sc, k, m, i, t }; });
  const st = m => m ? (m[1].replace(/\s/g, '').replace(/(\d)(MG|MCG)/, '$1 $2') + ' ' + m[2] + (m[3] || '').replace(/\s/g, '').replace(/(\d)ML/, '$1 mL').replace('/ML', '/mL')).replace(/ GM$/, ' G').replace(/MCG/g, 'mcg').replace(/MG/g, 'mg').replace(/ UNITS?/, ' units').replace(' %', '%').replace(/ G$/, ' g') : '';
  if (best) { used.add(best.i); o.name = best.k.name; o.how = best.k.how; o.raw = best.k.raw; o.strength = st(best.m); if (!o.strength) { const near = L.map((l, i) => [i, l.u.match(STR)]).filter(([i, m]) => m && !used.has(i) && !/QTY|NDC/.test(L[i].u)).sort((a, b) => Math.abs(a[0] - best.i) - Math.abs(b[0] - best.i))[0]; if (near && Math.abs(near[0] - best.i) < 4) o.strength = st(near[1]); }
    const after = best.t.slice(best.m ? best.m.index : 0) + ' ' + (L[best.i + 1] && !used.has(best.i + 1) ? L[best.i + 1].u : ''); for (const [n, r] of FORMS) if (r.test(after.replace(/([a-zA-Z])(\d)/g, '$1 $2'))) { o.form = n; break; } }
  const z = g.length ? { x0: Math.min(...g.map(p => p.x0)), x1: Math.max(...g.map(p => p.x1)), y0: Math.min(...g.map(p => p.y0)), y1: Math.max(...g.map(p => p.y1)) } : {}; return Object.assign(o, { box: z });
}
export function parsePhoto(lines, lib = {}) {
  let G = cluster(lines), R = G.map(g => readBottle(g, lib)); const core = R.map(r => !!r.name || !!r.rx), dist = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1) + Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  // 零散的文字并入最近的一瓶；离得远又有用法的单独留一条
  let ch = false; G.forEach((g, i) => { if (core[i]) return; let b = -1; G.forEach((_, j) => { if (core[j] && (b < 0 || dist(R[i].box, R[j].box) < dist(R[i].box, R[b].box))) b = j; }); if (b < 0) return; const h = g[0].h; if (dist(R[i].box, R[b].box) < 3 * h && !(R[i].sig && R[b].sig)) { G[b] = G[b].concat(g).sort((p, q) => Math.abs(p.y - q.y) < .5 * p.h ? p.x - q.x : p.y - q.y); G[i] = null; ch = true; } });
  // 只有处方号、没有药名的一堆，紧挨着只有药名的一堆 → 同一瓶上下两块
  if (ch) { G = G.filter(Boolean); R = G.map(g => readBottle(g, lib)); }
  for (let i = 0; i < R.length; i++) for (let j = 0; j < R.length; j++) if (i !== j && R[i] && R[j] && R[i].name && !R[i].rx && !R[i].sig && !R[j].name && dist(R[i].box, R[j].box) < 4 * G[i][0].h && Math.min(R[i].box.x1, R[j].box.x1) > Math.max(R[i].box.x0, R[j].box.x0)) { const a = R[i], b = R[j]; for (const k in b) if (!a[k]) a[k] = b[k]; R[j] = null; }
  return R.filter(r => r && (r.name || r.sig && (r.dose || r.frequency) || r.rx)).sort((a, b) => a.box.x0 - b.box.x0);
}
// ---- 多张照片合并 ----
export const FIELDS = ['name', 'strength', 'form', 'dose', 'frequency', 'route', 'prn', 'pharmacy', 'phone'];
const k = s => String(s || '').toUpperCase().replace(/[\s,.-]+/g, ''), eq = (a, b) => !a || !b || k(a) === k(b);
export function canMerge(it, e) {
  const same = f => eq(it[f], e[f]), rx = e.rx && it.rx.includes(e.rx); if (it.solo) return false;
  if (!e.name || !it.name) return !!rx && same('strength') && same('dose') && same('frequency'); if (k(it.name) !== k(e.name)) return false;
  if (rx) return same('strength') && same('form'); return ['strength', 'form', 'dose', 'frequency'].every(same);
}
export function addEntry(items, e, photo, mk) {
  if (!e.name && !e.rx) { // 只看到用法：和上一张照片里那瓶完全一样，就算同一瓶（不带入任何新内容）
    const p = items.filter(i => i.photos.some(x => x === photo - 1) && k(i.dose) === k(e.dose) && k(i.frequency) === k(e.frequency)); if (p.length === 1) { p[0].photos.push(photo); p[0].same = photo; return p[0]; } }
  let c = items.filter(i => canMerge(i, e)); const exact = c.filter(i => e.rx && i.rx.includes(e.rx) || i.strength && k(i.strength) === k(e.strength) && k(i.dose) === k(e.dose) && k(i.frequency) === k(e.frequency)); if (exact.length) c = exact.slice(0, 1);
  if (c.length !== 1) { const it = { ...mk(), rx: e.rx ? [e.rx] : [], photos: [photo], src: [e], edited: {}, conflict: {}, how: e.how, raw: e.raw, note: e.note, stores: e.pharmacy ? [e.pharmacy] : [] }; for (const f of FIELDS) it[f] = e[f] || ''; items.push(it); return it; }
  const it = c[0]; for (const f of FIELDS) { if (!it[f] && !it.edited[f] && e[f]) it[f] = e[f]; else if (e[f] && f !== 'pharmacy' && f !== 'phone' && !eq(it[f], e[f]) && !it.edited[f]) it.conflict[f] = e[f]; }
  if (!it.how) { it.how = e.how; it.raw = e.raw; } if (!it.note) it.note = e.note; if (e.rx && !it.rx.includes(e.rx)) it.rx.push(e.rx); if (!it.photos.includes(photo)) it.photos.push(photo); if (e.pharmacy && !it.stores.some(s => eq(s, e.pharmacy) || lev(k(s), k(e.pharmacy)) < 3)) it.stores.push(e.pharmacy); it.src.push(e); return it;
}
