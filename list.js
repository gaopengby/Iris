// 一张纸上写了很多种药的清单（手写或打印）：每种药一条。瓶签不走这里。
import { DRUGS, ALIKE, BRAND, SHORT, COMMON } from './lexicon.js';
import { lookup, parseSig, parseZh, strengthsOf, lev, FORMS, STR, RX, VERB, NOT, isZh, SALT } from './parser.js';
import { UNITS } from './dosing.js'; import { TABLE, routeOf } from './route.js';
const NAMES = new Set(TABLE.split(/\s+/).filter(w => /^[A-Z][A-Z_-]{4,}$/.test(w)).map(w => w.replace(/_/g, ' ')));
const sq = s => String(s).toUpperCase().replace(/[^A-Z]/g, ''), up = s => String(s).toUpperCase().replace(/[，]/g, ',').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[＃]/g, '#').replace(/\s+/g, ' ').trim();
const STOP = /ACTIVE INGRED|DRUG FACTS|SUPPLEMENT FACTS|SERVING|DAILY VALUE|EACH (TABLET|CAPLET|CAPSULE|SOFTGEL)|GENERIC FOR|INGREDIENTS/, MARK = /TRIPLE CAMERA|BLACK ?SHARK|SHOT ON|XIAOMI|REDMI|LEICA/;
const VITS = /^(VITAMIN|ZINC|IRON|BIOTIN|NIACIN|RIBOFLAVIN|THIAMINE|PYRIDOXINE|FOLIC|CALCIUM|MAGNESIUM|POTASSIUM|PHYTONADIONE|CYANOCOBALAMIN|CHOLECALCIFEROL)/;
const SOME = /^\W*(AS NEEDED|PRN|P\.R\.N|WHEN NEEDED|IF NEEDED|ONLY (IF|WHEN) NEEDED|OCCASION)|有时|偶尔|需要时|必要时/, isSome = t => { const q = sq(t); return SOME.test(t) || q.length > 5 && q.length < 12 && (lev(q, 'SOMETIME') < 3 || lev(q, 'SOMETIMES') < 3) || /^SOME ?TIMES? /.test(t); }, isTake = t => { const q = sq(t); return q.length > 4 && q.length < 10 && lev(q, 'TAKEIT') < 3; };
const FUZ = /^([0-9AOLISZBQ|][0-9AOLISZBQ|.,]*?) ?(MCG|M[GQYR9]?|UNG|[NRWVU]G)$/, looksS = w => /\d/.test(w) || FUZ.test(w);
// 手写数字容易看混的字母，列出所有可能的数
const MAY = { A: '24', O: '0', L: '1', I: '1', '|': '1', S: '58', Z: '2', B: '86', Q: '9' }, tries = s => [...s.replace(/,/g, '.')].reduce((a, c) => a.flatMap(x => [...(MAY[c] || c)].map(y => x + y)), ['']).slice(0, 200).map(Number).filter(x => x > 0);
const generic = n => { const b = n.split(' ').filter(w => !SALT.includes(w)).join(' '); return BRAND[b] || b; };
function official(name) { const v = [...strengthsOf(name), ...strengthsOf(generic(name))].map(s => { const m = s.match(/^([\d.]+) ?(MCG|MG|G)$/i); return m ? +m[1] * ({ MCG: .001, MG: 1, G: 1000 })[m[2].toUpperCase()] : 0; }).filter(Boolean); return v.length ? v : COMMON[generic(name)] || []; }
// 规格：看得清的照读；看着像但不清楚的，只有恰好对上一个真实规格才用，否则留空
function strength(rest, name) {
  const t = rest.replace(/(\d)O(?=[O\d]|\b| ?M)/g, '$10').replace(/(\d)O(?=[O\d]|\b| ?M)/g, '$10'), m = t.match(STR), ok = official(name); // 2O MG → 20 MG
  if (m && !(m[2] === 'G' && parseFloat(m[1]) >= 10)) { const u = m[2].replace('GM', 'G').replace('IU', 'UNITS').replace(/^UNIT$/, 'UNITS'); if (!(m.index && /[A-Z|]/.test(t[m.index - 1]))) return { v: `${m[1].replace(/\s/g, '').replace(/(\d)(MG|MCG)/, '$1 $2')} ${u}${(m[3] || '').replace(/\s/g, '').replace(/(\d)ML/, '$1 mL').replace('/ML', '/mL')}`.replace(/MCG/g, 'mcg').replace(/MG/g, 'mg').replace(/UNITS/, 'units').replace(/ G$/, ' g').replace(' %', '%'), cut: m[0], src: t }; }
  for (const w of [...t.matchAll(/(?<![A-Z0-9])([0-9AOLISZBQ|][0-9AOLISZBQ|.,]*) ?(MCG|M[GQYR9]?|UNG|[NRWVU]G|G)(?![A-Z0-9])/g)]) { const c = [...new Set(tries(w[1]))].filter(x => ok.some(y => Math.abs(x - y) < 1e-9)); if (c.length === 1) return { v: c[0] + ' mg', cut: w[0], src: t }; const z = w[1].replace(/(?<=\d)O/g, '0'); if (/^\d[\d.]*$/.test(z) && /^(M[GQYR9]?|[NRW]G)$/.test(w[2]) && !ok.length) return { v: z + ' mg', cut: w[0], src: t }; return { v: '', cut: w[0], src: t }; }
  return { v: '', cut: '', src: t };
}
const clean = t => up(t).replace(/^[^A-Z\d\u4e00-\u9fff]*(?:[\dOIL]{1,2} ?[.、):\]]+ ?|\d{1,2}(?=[A-Z]{3}))?[^A-Z\d\u4e00-\u9fff(]*/, '');
// 一段文字开头是不是药名。返回 {name, how, raw, rest, known}
function head(text, lib) {
  const par = [], t = clean(text).replace(/\(([^)]*)\)?|(?<=[A-Z])C?(?=THERA-?M\)?)/g, (m, a) => { if (a) par.push(a); return ' '; }).replace(/([A-Z]{4})(\d)/g, '$1 $2').replace(/ (MG|MCG)(?=[A-Z])/g, ' $1 ').trim(), all = t.split(' '), w = []; for (const x of all) { if (w.length > 3 || w.length && looksS(x) || /^[#*\-–=]/.test(x) || w.length && SIG.test(x)) break; w.push(x.replace(/[,;:]+$/, '')); if (/[,;:]$/.test(x)) break; } if (!w.length || sq(w[0]).length < 2 && !/^B-?12/.test(t)) return null;
  const after = n => all.slice(n).join(' '), hit = (n, how) => { const c = w.slice(0, n).join(' '); if (sq(c).length < 3) return null; if (how.includes('exact') && (BRAND[c] || NAMES.has(c))) return { name: c, how: 'exact', raw: c, rest: after(n), known: true }; const k = lookup(c, lib); return how.includes(k.how) && Math.abs(sq(k.name).length - sq(c).length) < 4 ? { name: k.name, how: k.how, raw: k.raw, rest: after(n), known: true } : k.how === 'alias' && how.includes('alias') ? { name: k.name, how: 'alias', raw: k.raw, rest: after(n), known: true } : null; };
  let r = null; for (let n = w.length; n > 1 && !r; n--) r = hit(n, ['exact', 'alias']); if (!r) for (const [re, v] of SHORT) { const m = t.match(re); if (m && !(w.length === 1 && hit(1, ['exact']))) { const v2 = typeof v === 'string' ? v : v(m); r = { name: v2, how: sq(m[0]) === sq(v2) ? 'exact' : 'fixed', raw: m[0].trim(), rest: (v2 === 'MULTIVITAMIN' ? m[0].replace(/^[^#\d]*/, '') + ' ' : '') + t.slice(m[0].length), known: true }; break; } }
  r ??= hit(1, ['exact', 'alias']); for (let n = w.length; n > 0 && !r; n--) r = hit(n, ['fixed']);
  if (!r) for (const n of [1, 2]) { const key = sq(w.slice(0, n).join('')); if (n > w.length || key.length < 7) continue; const S = [...new Set([...DRUGS, ...Object.keys(BRAND)])].map(d => [lev(key, sq(d)), d]).sort((a, b) => a[0] - b[0]), [d, nm] = S[0]; if (d < 3 && S[1][0] - d > 1 && !ALIKE.some(g => g.includes(nm))) { r = { name: nm, how: 'fixed', raw: w.slice(0, n).join(' '), rest: after(n), known: true }; break; } }
  if (!r) for (const p of par) { const k = lookup(p, lib); if (['exact', 'alias', 'fixed'].includes(k.how)) { r = { name: k.name, how: 'fixed', raw: w.join(' '), rest: after(w.length), known: true }; break; } }
  if (r && r.name === 'INSULIN' && w[1]) r = { ...r, name: w.join(' '), rest: after(w.length) };
  return r || { name: w.join(' '), how: 'unknown', raw: w.join(' '), rest: after(w.length), known: false };
}
const SIG = /^(TAKE|GIVE|INHALE|INJECT|APPLY|USE|ONE|TWO|QD|BID|TID|QID|QHS|QAM|QPM|PRN|DAILY|TWICE|ONCE|EVERY|EACH|TABS?|CAPS?|TABLETS?|CAPSULES?|BY|PO|FOR|AT|HS|AM|PM|NIGHTLY|WEEKLY)\b/;
const HINT = /\b(\d ?X|X ?\d|B\W?[I1L]\W?D|T\W?[I1L]\W?D|Q\W?\d?\w{1,2}|AM|PM|A\.M|P\.M|DA[IL1]LY|DAYS?|WEEKS?|WEEKLY|WK|HOURS?|HRS?|NIGHT|BED\w*|TIMES|EVERY|MON|TUES?|WED|THURS?|FRI|SAT|SUN|MONTH\w*)\b|[每次周早晚睡日天]/;
function entry(h, tail, line, lib) {
  let rest = up(h.rest + ' ' + tail).replace(/\(([^)]*)\)?/g, ' $1 ').replace(/\bB\.?[I1L]\.?D\b\.?/g, 'BID').replace(/\bT\.?[I1L]\.?D\b\.?/g, 'TID').replace(/\bQ\.?[I1L]\.?D\b\.?/g, 'QID').replace(/\bQ\.D\b\.?/g, 'QD').replace(/(?<!\d ?)\b(IN THE )?([AP])\.?M\b\.?/g, ' Q$2M').replace(/ (Q[AP]M) ?[&\/+] ?(Q[AP]M)/g, ' $1 AND $2'); const o = { name: h.name, how: h.how, raw: h.raw, strength: '', form: '', dose: '', frequency: '', route: '', prn: '', note: '', pharmacy: '', phone: '', rx: '', sig: '', qty: '', ndc: '', list: true, line: line.trim() };
  const n = rest.match(/[#*] ?([1-4])(?![\d.])/); rest = rest.replace(/[#*] ?\d+/, ' ');
  // 单一成分写成“2.5-5 mg”是每次用量的范围，不是规格
  const rg = rest.match(/(?<![A-Z\d.])(\d[\d.]*) ?(?:MG)? ?(?:-|TO) ?(\d[\d.]*) ?M[GQY9]/); if (rg && h.known && !/[-\/+]/.test(h.name) && +rg[2] > +rg[1] && rg[2] / rg[1] <= 4) { o.dose = `${+rg[1]}-${+rg[2]} mg`; rest = rest.replace(rg[0], ' '); }
  else { const s = strength(rest, h.name); o.strength = s.v; rest = s.cut ? s.src.replace(s.cut, ' ') : s.src; if (/^[\d,.]+ units$/.test(o.strength) && routeOf({ name: h.name }) === 'subcutaneous') { o.dose = o.strength; o.strength = ''; } } // 胰岛素写的“20 units”是每次用量
  for (const [f, re] of FORMS) if (re.test(rest)) { o.form = f; break; }
  const g = isZh(rest) ? parseZh(rest, o.form) : parseSig(rest.replace(/\bX\b(?! ?\d)/g, ' ')); for (const k of ['dose', 'frequency', 'route', 'prn', 'note']) o[k] ||= g[k]; o.sig = rest.trim();
  if (!o.dose && n) o.dose = n[1] + (/CAPS/.test(o.form) ? ' capsule' : /TAB/.test(o.form) ? ' tablet' : ' pill') + (n[1] > 1 ? 's' : ''); if (!o.frequency && HINT.test(rest.replace(new RegExp(`\\b\\d+ ?(${UNITS})\\b`, 'gi'), ' '))) o.unread = true; return o;
}
export function parseList(L, lib = {}) {
  if (L.length < 2 || STOP.test(L.map(l => l.t.toUpperCase()).join(' '))) return null; const an = L.filter(l => l.w > l.h * 3).map(l => l.a || 0).sort((a, b) => a - b), A = an.length ? an[an.length >> 1] : 0, c = Math.cos(A), s = Math.sin(A);
  const P = L.map(l => { const x = l.cx * c + l.cy * s, y = -l.cx * s + l.cy * c; return { t: l.t, u: up(l.t), x0: x - l.w / 2, x1: x + l.w / 2, y, h: l.h }; }).filter(p => !MARK.test(p.u)); const hs = P.map(p => p.h).sort((a, b) => a - b), H = hs[hs.length >> 1] || 1;
  // “有时吃”“需要时”这类旁注单独拿出来，对着哪几行就算哪几行的
  const some = P.filter(p => isSome(p.u)); for (const p of P) if (!some.includes(p) && isTake(p.u) && some.some(q => Math.abs(q.y - p.y) < 2 * H && Math.min(q.x1, p.x1) > Math.max(q.x0, p.x0))) some.push(p);
  const B = P.filter(p => !some.includes(p)).sort((a, b) => a.y - b.y), rows = []; for (const p of B) { const r = rows.find(r => Math.abs(r.y - p.y) < .5 * Math.max(H * .8, Math.min(r.h, p.h))); if (r) r.b.push(p); else rows.push({ y: p.y, h: p.h, b: [p] }); }
  const E = [], rest = []; rows.sort((a, b) => a.y - b.y).forEach((r, ri) => { r.b.sort((a, b) => a.x0 - b.x0); let cur = null, num = false; for (const p of r.b) {
    if (/^\W*[\dOIL]{1,2}\W*$/.test(p.u) && !cur) { num = true; continue; } const numbered = num || /^\W*[\dOIL]{1,2} ?[.、)]/.test(p.u) || /^\d{1,2}[A-Z]{3}/.test(p.u), sig = SIG.test(clean(p.t)) || VERB.test(p.u) || /^[\d#*]/.test(clean(p.t)), h = sig ? null : head(p.t, lib);
    if (h && (h.known || !cur && sq(h.name).length > 3)) { cur = { h, tail: '', line: p.t, y: r.y, ri, num: numbered, x0: p.x0, x1: p.x1 }; E.push(cur); } else if (cur) { cur.tail += ' ' + p.t; cur.line += ' ' + p.t; } else { const q = E.filter(e => ri - e.ri < 3 && Math.min(e.x1, p.x1) > Math.max(e.x0, p.x0)).pop(), g = parseSig(p.u); if (q && (g.dose || g.frequency)) { q.tail += ' ' + p.t; q.line += ' / ' + p.t; q.ri = ri; } else rest.push(p.t); } num = false; } });
  const K = E.filter(e => e.h.known), col = K.map(e => K.filter(f => Math.min(e.x1, f.x1) > Math.max(e.x0, f.x0))).sort((a, b) => b.length - a.length)[0] || [], nn = new Set(col.map(e => e.h.name)).size, gaps = col.slice(1).map((e, i) => rows.filter(r => r.y > col[i].y + 1 && r.y < e.y - 1 && !E.some(f => f.y === r.y)).length).sort((a, b) => a - b), gap = gaps[gaps.length >> 1] ?? 9;
  if (!(nn >= 3 || nn >= 2 && col.filter(e => e.num).length >= 2) || gap > 1 || gap > 0 && P.some(p => RX.test(p.u)) || col.every(e => VITS.test(e.h.name))) return null;
  // 没认出药名的行：有编号或有规格的保留，其余不当成药，列出来提醒
  const good = E.filter(e => { if (e.h.known) return true; const t = up(e.line); const q = parseSig(t); if (!NOT.test(up(e.h.name)) && !/NAME|ALLERG|PHONE|ADDRESS|MEDIC(ATION|INE)|^\W*(MR|MRS|MS|DR)\b|DOSE|LIST/.test(t) && (e.num || STR.test(t) || /[#*] ?[1-4]\b/.test(t))) return true; const p = E.filter(f => f !== e && f.h.known && f.y < e.y).pop(); if (p && (q.dose || q.frequency) && e.y - p.y < 2.5 * H) { p.tail += ' ' + e.line; p.line += ' / ' + e.line; } else rest.push(e.line); return false; });
  const blocks = []; for (const p of some.sort((a, b) => a.y - b.y)) { const b = blocks.find(b => p.y - b.y1 < 1.6 * H && Math.min(b.x1, p.x1) > Math.max(b.x0, p.x0)); if (b) { b.y1 = p.y + p.h / 2; b.t += ' ' + p.t; } else blocks.push({ y0: p.y - p.h / 2, y1: p.y + p.h / 2, x0: p.x0, x1: p.x1, t: p.t }); }
  const out = good.map(e => { const o = entry(e.h, e.tail, e.line, lib); o.box = { x0: e.x0, x1: e.x1, y0: e.y - H / 2, y1: e.y + H / 2 }; const b = blocks.find(b => { const on = good.filter(f => f.y > b.y0 - .1 * H && f.y < b.y1 + .1 * H); return on.length ? e.y > b.y0 - .9 * H && e.y < b.y1 + .6 * H : e.y > b.y1 && !blocks.some(q => q !== b && q.y0 > b.y1 && q.y0 < e.y); }); if (b && !o.prn && !/as needed/.test(o.frequency) && !(o.frequency && o.frequency !== 'daily')) { o.frequency = 'as needed'; o.aside = b.t; o.unread = false; } return o; });
  out.rest = rest.filter(t => !/^\W*(MY |CURRENT |PATIENT )?(MEDS?\b|MEDIC|DRUG|PRESCRIP|RX)|NAME|PATIENT|DOB|BIRTH|STRENGTH|DIRECTION|ALLERG|DATE|DOCTOR|PHONE|ADDRESS|PHARMACY|药单|用药清单|姓名/i.test(t) && sq(t).length > 3 || isZh(t) && t.length > 5).slice(0, 8); return out;
}

// ---- 药房打印的处方记录：日期、处方号、药名、数量、医生排成几列，用法单独写在药名下面 ----
const DAY = '\\d{0,2}\\/\\d{1,2}\\/(?:20\\d\\d|\\d\\d)', DRX = new RegExp(`(${DAY}) ?#?(\\d{5,9})[A-Z]?$`), DAY1 = new RegExp(`${DAY}$`), REF = /^\d{1,2} ?\/ ?\d{1,2}(?= |$|[A-Z])/, HEADS = [/\bR[X×] ?(#|NO|NUM)/, /DRUG|MEDICATION|DESCRIPTION/, /\bQTY|QUANTITY/, /PRESCRIBER|DOCTOR|PHYSICIAN/, /\bREF(#|ILL|S\b)/, /DATE|FILL/];
const useful = u => { if (VERB.test(u)) return true; const g = parseSig(u); return !!(g.dose && g.frequency); }, dayNo = d => { const [m, n, y] = String(d).split('/').map(Number); return (y % 100) * 1e4 + m * 100 + n; };
export function parseProfile(L, lib = {}) {
  if (L.length < 4) return null; const an = L.filter(l => l.w > l.h * 5).map(l => l.a || 0).sort((a, b) => a - b), A = an.length ? an[an.length >> 1] : 0, c = Math.cos(A), s = Math.sin(A);
  const P = L.map(l => { const x = l.cx * c + l.cy * s, y = -l.cx * s + l.cy * c; return { t: l.t, u: up(l.t), x0: x - l.w / 2, x1: x + l.w / 2, y, h: l.h }; }).filter(p => !MARK.test(p.u)).sort((a, b) => a.y - b.y), hs = P.map(p => p.h).sort((a, b) => a - b), H = hs[hs.length >> 1] || 1, near = (p, q, k = .6) => Math.abs(p.y - q.y) < k * H;
  // 表头：同一行里至少有三个栏目名，其中有处方号和药名
  const hd = P.find(p => { const t = P.filter(q => near(p, q)).map(q => q.u).join(' '); return HEADS[0].test(t) && HEADS[1].test(t) && HEADS.filter(r => r.test(t)).length > 2; });
  // 每种药从“日期 + 处方号”那一行开始
  let N = []; for (const p of P) { let m = p.u.match(DRX); if (m) N.push({ p, y: p.y, x: p.x1, day: m[1], rx: m[2] }); else if (/^#?\d{6,9}$/.test(p.u)) { const d = P.find(q => q !== p && near(p, q) && DAY1.test(q.u)); if (d) N.push({ p, d, y: p.y, x: p.x1, day: d.u.match(DAY1)[0], rx: p.u.replace('#', '') }); } }
  const xs = N.map(n => n.x).sort((a, b) => a - b), mx = xs[xs.length >> 1]; N = N.filter(n => Math.abs(n.x - mx) < 5 * H && (!hd || n.y > hd.y)); // 最后一页可能只剩一两种药，又没有表头：同一行里还要有 30.00 这样的数量，才算处方记录，免得把药瓶当成药单
  if (!N.length || !hd && N.length < 3 && (P.some(p => RX.test(p.u)) || !N.every(n => P.some(q => near(n, q) && /^\d{1,4}\.\d{2,3}$/.test(q.u))))) return null;
  const sigs = new Set(P.filter(p => (!hd || p.y > hd.y + .6 * H) && !STR.test(p.u.replace(VERB, '')) && useful(p.u) || VERB.test(p.u))), strs = P.filter(p => !sigs.has(p) && STR.test(p.u) && p.y > N[0].y - .6 * H);
  const q0 = P.filter(p => /^\d{1,4}\.\d{2,3}$/.test(p.u) && p.y > N[0].y - H).map(p => p.x0).sort((a, b) => a - b), Q = q0.length > 1 ? q0[q0.length >> 1] : 1e9, side = strs.filter(p => p.x0 < Q).length * 2 >= strs.length;
  const isDay = p => DRX.test(p.u) || DAY1.test(p.u) || /^#?\d{5,9}[A-Z]?$/.test(p.u), body = p => !sigs.has(p) && !isDay(p) && !/^[\d\s.,\/-]+$/.test(p.u) && !(side && p.x0 > Q - H) && !/^(\d+ )?[A-Z'.-]+( [A-Z'.-]+)?, ?[A-Z'. -]+$/.test(p.u) && !/ALLERG|\bPAGE\b|TOTAL|PHARMAC|\bDOB\b|PATIENT|PRINTED|ADDRESS|PHONE/.test(p.u);
  const out = [], rest = [], make = (n, B, last) => { // B：这种药名下的全部文字，按上下顺序
    if (!B.length) return; const si = B.findIndex(p => sigs.has(p)), S = si < 0 ? null : B[si], y0 = n ? n.y : B[0].y, D = B.filter(p => body(p) && (S ? p.y < S.y - .4 * H : p.y < y0 + 3.6 * H)).sort((a, b) => near(a, b, .45) ? a.x0 - b.x0 : a.y - b.y), G = S ? [S] : [];
    if (S) for (const p of B) if (p !== S && p.y > S.y - .5 * H && !isDay(p)) { const l = G[G.length - 1]; if (near(p, l, .5) && p.x0 > l.x1 - H || p.y > l.y + .5 * H && p.y - l.y < 1.9 * H && Math.abs(p.x0 - S.x0) < 3 * H && !STR.test(p.u) && !B.some(q => q !== p && near(p, q, .5)) && !/PAGE|TOTAL|PHARMAC|PRINTED/.test(p.u)) G.push(p); else if (p.y > l.y + .5 * H) break; }
    // 下一种药的处方号没读出来时，用法后面还会有药名：另起一种
    const end = G.length ? G[G.length - 1].y : 1e9, more = B.filter(p => p.y > end + .5 * H);
    const raw = D.map(p => p.u.replace(REF, ' ')).join(' ').replace(/\*+/g, ' ').replace(/([A-Z]{3})(\d)/g, '$1 $2').replace(/(MG|MCG|%)(?=(TAB|CAP|SOL|CRE|OIN|GEL|FILM|SUS)[A-Z]*)/g, '$1 ').replace(/\s+/g, ' ').trim(), sig = G.map(p => p.u).join(' '), m = raw.match(STR);
    let nm = (m ? raw.slice(0, m.index) : raw).replace(/\b(TABLETS?|TABS?|CAPSULES?|CAPS?|CAPLETS?|SOFTGELS?|SOLN?|SOLUTION|SUSP|CREAM|OINT\w*|FILM|PATCH(ES)?)\b.*$/, '').replace(/[^A-Z0-9 +\/-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (sq(nm).length > 2 && (m || S || n)) { const g = parseSig(sig), v = strength(raw.slice(m ? m.index : 0), nm).v, k = lookup(nm, lib), short = SHORT.find(([re]) => re.test(nm)); let how = k.how; const old = nm; if (how === 'alias' || how === 'fixed') nm = k.name; else if (how !== 'exact' && short) { nm = typeof short[1] === 'string' ? short[1] : short[1](nm.match(short[0])); how = 'exact'; }
      const o = { name: nm, how, raw: old, strength: v, form: '', ...g, pharmacy: '', phone: '', rx: n ? n.rx : '', sig, qty: '', ndc: '', list: true, line: (raw + (sig ? ' / ' + sig : '')).trim() }; for (const [f, re] of FORMS) if (re.test(raw)) { o.form = f; break; } if (!o.form && /\bFILM\b/.test(raw) && /PATCH/.test(sig)) o.form = 'PATCH';
      const q = B.find(p => /^\d{1,4}\.\d{2,3}$/.test(p.u)); if (q) o.qty = String(parseFloat(q.u)); if (!o.frequency) o.unread = true; const all = [...D, ...G]; o.box = { x0: Math.min(...all.map(p => p.x0)), x1: Math.max(...all.map(p => p.x1)), y0: y0 - H / 2, y1: (G.length ? end : Math.max(...D.map(p => p.y))) + H / 2 }; o.day = n ? n.day : ''; out.push(o);
    } else if (n) rest.push(`Rx ${n.rx}${sig ? ' ' + sig : ''}`);
    if (more.some(p => body(p) && STR.test(p.u))) make(null, more, last);
  };
  const lo = hd ? hd.y + .6 * H : -1e9, top = P.filter(p => p.y > lo && p.y < N[0].y - .55 * H); if (hd && top.some(p => body(p) && STR.test(p.u))) make(null, top);
  N.forEach((n, i) => make(n, P.filter(p => p.y >= n.y - .55 * H && (i + 1 === N.length || p.y < N[i + 1].y - .55 * H)), i + 1 === N.length));
  if (!out.length) return null; const F = []; for (const o of out) { const i = o.rx ? F.findIndex(x => x.rx === o.rx) : -1; if (i < 0) F.push(o); else if (dayNo(o.day) > dayNo(F[i].day)) F[i] = o; } // 同一处方号配过几次，只留最近一次
  const ph = P.find(p => (!hd || p.y < hd.y) && /PHARMAC|\bCVS\b|WALGREENS|RITE ?AID|DUANE|WALMART|COSTCO/.test(p.u) && !/NAME|PHARMACY ?:|PROFILE|RECORD|HISTORY/.test(p.u)); if (ph) F.forEach(o => { o.pharmacy = ph.t.trim(); }); F.forEach(o => { delete o.day; }); F.rest = rest.slice(0, 8); return F;
}

// ---- 打印的表格：一列药名，一列用法，后面是数量、续配次数。每格可以有两三行，先认列，再认格 ----
const CONT = /^\W*(MG|MCG|ML|GM?|UNITS?|IU|%|MEQ|ORAL|TABLETS?|TABS?|CAPSULES?|CAPS?|CAPLETS?|SOFTGELS?|EMULSION|SOLUTION|SUSPENSION|CREAM|OINTMENT|GEL|LOTION|PATCH|SPRAY|INHALER|AEROSOL|POWDER|OPHTHALMIC|TOPICAL|NASAL|OTIC|EXTERNAL|SUBCUTANEOUS|INJECT\w*|PEN|KIT|EXTENDED|DELAYED|RELEASE|DISINTEGRATING|CHEWABLE|COATED|HOUR|HR|ER|XR|DR|EC|SR|\d|\()(?![A-Z])/, CONT2 = /^\W*[\d(]/;
const FW = ['TABLET', 'CAPSULE', 'EMULSION', 'SOLUTION', 'SUSPENSION', 'OINTMENT'], fixw = u => { const w = u.replace(/[^A-Z]/g, ''); return w.length > 3 && !/ \w/.test(u) && FW.find(f => lev(f, w) < 3) || u; }, noPar = t => t.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
const WAY = [[/\bORAL\b/, 'oral'], [/OPHTH/, 'ophthalmic'], [/\bOTIC\b/, 'otic'], [/\bNASAL\b/, 'nasal'], [/SUBCUT/, 'subcutaneous'], [/INHAL|AEROSOL/, 'inhalation'], [/TRANSDERMAL/, 'transdermal'], [/TOPICAL|EXTERNAL/, 'topical'], [/RECTAL/, 'rectal'], [/VAGINAL/, 'vaginal'], [/SUBLINGUAL/, 'sublingual']];
const sigish = u => VERB.test(u) || /^\W*(\d|ONE|TWO|HALF)[\d\/. -]* ?(TAB|CAP|PILL|PO\b|DROP|GTT|PUFF|SPRAY|PATCH|UNIT|ML|TSP|BY MOUTH|PER MOUTH)/.test(u) || /\b(QD|BID|TID|QID|QHS|QWK|PRN|DAILY|TWICE|BEDTIME|TIMES?|EVERY)\b/.test(u);
export function parseTable(L, lib = {}) {
  if (L.length < 8 || STOP.test(L.map(l => l.t.toUpperCase()).join(' ')) || L.some(l => RX.test(up(l.t)))) return null;
  // 纸有弯折时左右两边斜度不同：按每行字的斜度拉直
  const W = L.filter(l => l.w > l.h * 4), md = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }; if (W.length < 4) return null;
  const xm = md(W.map(l => l.cx)), lf = W.filter(l => l.cx <= xm), rt = W.filter(l => l.cx > xm), a1 = md(lf.map(l => l.a || 0)), b1 = md(lf.map(l => l.cx)), a2 = rt.length > 2 ? md(rt.map(l => l.a || 0)) : a1, b2 = rt.length > 2 ? md(rt.map(l => l.cx)) : b1 + 1, k = b2 - b1 > 1 ? Math.max(-3e-3, Math.min(3e-3, (a2 - a1) / (b2 - b1))) : 0;
  const flat = (x, y) => y - (a1 * (x - b1) + k * (x - b1) ** 2 / 2), A = (a1 + a2) / 2;
  let P = L.map(l => ({ t: l.t, u: up(l.t), x0: l.cx - l.w / 2 + A * l.cy, x1: l.cx + l.w / 2 + A * l.cy, y: flat(l.cx, l.cy), h: l.h })).filter(p => !MARK.test(p.u)); const H = md(P.map(p => p.h)) || 1, near = (p, q, z) => Math.abs(p - q) < z * H;
  const mode = a => { let b = [0, 0]; for (const v of a) { const n = a.filter(w => near(v, w, 1)); if (n.length > b[0]) b = [n.length, md(n)]; } return b; };
  const [n1, X1] = mode(P.filter(p => STR.test(p.u) && !sigish(p.u) && p.x1 - p.x0 > 4 * H).map(p => p.x0)); if (n1 < 3) return null;
  const [n2, X2] = mode(P.filter(p => p.x0 > X1 + 5 * H && sigish(p.u) && p.x1 - p.x0 > 2 * H).map(p => p.x0)); if (n2 < 3) return null;
  // 药名和用法连成一块时，在两列交界处切开
  P = P.flatMap(p => { if (!(near(p.x0, X1, 2.5) || p.x0 < X1) || p.x1 < X2 + 1.2 * H) return [p]; const at = (X2 - p.x0) / (p.x1 - p.x0) * p.t.length, sp = [...p.t.matchAll(/ /g)].map(m => m.index).sort((a, b) => Math.abs(a + .5 - at) - Math.abs(b + .5 - at))[0]; if (sp == null || Math.abs(sp + .5 - at) > 4) return [{ ...p, bad: true }]; const l = p.t.slice(0, sp), r = p.t.slice(sp + 1); return [{ ...p, t: l, u: up(l), x1: X2 - H * .4 }, { ...p, t: r, u: up(r), x0: X2 }]; });
  const isHead = u => /^\W*(DRUG( NAME)?|MEDICATIONS?( NAME)?|NAME|SIG|DIRECTIONS?|INSTRUCTIONS?|QTY|QUANTITY|REFILLS?|DAW|REFILL DAW)\W*$/.test(u), hy = Math.max(-1e9, ...P.filter(p => isHead(p.u)).map(p => p.y)), Q = P.filter(p => p.x0 > X2 + 3 * H && p.y > hy + .5 * H && /^\d{1,4}$/.test(p.u)), xq = Math.min(1e9, ...P.filter(p => /^\W*(QTY|QUANTITY)/.test(p.u)).map(p => p.x0), ...(Q.length > 2 ? [mode(Q.map(p => p.x0))[1]] : []));
  const S0 = P.filter(p => p.y > hy + .4 * H && p.x0 > X2 - 1.2 * H && p.x0 < xq - H && !isHead(p.u) && !/^\d+$/.test(p.u)), D0 = P.filter(p => p.y > hy + .4 * H && p.x0 < X2 - 1.2 * H && !/\b(DOS|DOB|NAME|PATIENT|CLINIC|PHARMACY|DATE|ALLERG\w*|PHONE|ADDRESS|PAGE)\b|\d+\/\d+\/\d{2,4}|:/.test(p.u)).sort((a, b) => near(a.y, b.y, .5) ? a.x0 - b.x0 : a.y - b.y);
  // 药名一列：上一种已经写全（有规格），这一行又不是“MG Oral Tablet”之类的下半句，就是新的一种
  const R = []; for (const p of D0) { const c = R[R.length - 1]; if (c) p.u = fixw(p.u); if (c && near(p.y, c.y1, .5)) { c.t += ' ' + p.u; c.bad ||= p.bad; continue; } if (c && p.y - c.y1 < (STR.test(noPar(c.t)) ? 2.2 : 1.55) * H && (CONT.test(p.u) || CONT2.test(p.u) || !STR.test(noPar(c.t)) || /[-\/,]$/.test(c.t))) { c.t += ' ' + p.u; c.y1 = p.y; c.bad ||= p.bad; } else R.push({ t: p.u, y0: p.y, y1: p.y, x0: p.x0, s: [], bad: p.bad }); }
  const G = R.filter(r => STR.test(r.t) || lookup(r.t.replace(CONT, ' '), lib).how === 'exact'); if (G.length < 3) return null; const rest = R.filter(r => !G.includes(r));
  for (const p of S0) { const d = G.map(r => [Math.max(0, r.y0 - p.y, p.y - r.y1) + Math.abs(p.y - (r.y0 + r.y1) / 2) * .01, r]).sort((a, b) => a[0] - b[0]); if (d[0][0] < 1.3 * H) d[0][1].s.push(p); }
  if (G.filter(r => r.s.length).length < G.length * .6) return null;
  // 一种药对上了两个数量，说明中间漏认了一种药，分不清哪句用法是谁的：用法留空，请人看照片
  const QC = Q.filter(q => near(q.x0, xq, 4)); for (const q of QC) { const d = G.map(r => [Math.max(0, r.y0 - q.y, q.y - r.y1) + Math.abs(q.y - (r.y0 + r.y1) / 2) * .01, r]).sort((a, b) => a[0] - b[0])[0]; if (d[0] < 1.3 * H) d[1].q = (d[1].q || 0) + 1; } for (const r of G) if (r.q > 1 || r.bad) { r.line = r.s.map(p => p.u).join(' '); r.s = []; }
  const out = G.map(r => { const raw = r.t.replace(/\s+/g, ' ').trim(), bare = noPar(raw), t = STR.test(bare) ? bare : raw, m = t.match(STR), sig = r.s.sort((a, b) => near(a.y, b.y, .5) ? a.x0 - b.x0 : a.y - b.y).map(p => p.u).join(' '), tail = t.slice(m ? m.index : 0);
    let v = strength(tail, '').v; const two = tail.match(/^([\d.,]+) ?- ?([\d.,]+) ?(MG|MCG) ?[-\/] ?(MCG|UNITS?|IU)\b/); if (two) v = `${two[1]} ${two[3].toLowerCase()}-${two[2]} ${two[4] === 'MCG' ? 'mcg' : 'units'}`;
    let nm = (m ? t.slice(0, m.index) : t.replace(/\b(ORAL|TABLETS?|CAPSULES?)\b.*$/, '')).replace(/[^A-Z0-9 +\/-]/g, ' ').replace(/\s+/g, ' ').trim(); const q = lookup(nm, lib), old = nm; if (q.how === 'alias' || q.how === 'fixed') nm = q.name;
    const o = { name: nm, how: q.how, raw: old, strength: v, form: '', ...parseSig(sig), pharmacy: '', phone: '', rx: '', sig, qty: '', ndc: '', list: true, line: raw + (sig || r.line ? ' / ' + (sig || r.line) : '') }; for (const [f, re] of FORMS) if (re.test(tail)) { o.form = f; break; } o.route ||= (WAY.find(([re]) => re.test(tail)) || [])[1] || '';
    if (!o.frequency) o.unread = true; const all = r.s; o.box = { x0: r.x0, x1: Math.max(X2, ...all.map(p => p.x1)), y0: r.y0 - H / 2, y1: r.y1 + H / 2 }; return o; }).filter(o => sq(o.name).length > 2);
  if (out.length < 3) return null; out.rest = rest.map(r => r.t).filter(t => !/NAME|PATIENT|DOB|BIRTH|ALLERG|DATE|DOS\b|DOCTOR|PHONE|ADDRESS|PHARMACY/.test(t) && sq(t).length > 3).slice(0, 8); return out;
}
