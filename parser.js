// 把一张照片里的文字行整理成一瓶一瓶的药。只取标签上写着的内容，读不到就留空。
import { DRUGS, ALIKE, BRAND } from './lexicon.js';
import { canonFreq, words, UNITS, AMT } from './dosing.js'; import { parseList, parseProfile, parseTable } from './list.js'; import { formOf, routeOf, notDaily, setRoutes } from './route.js';
export const SALT = 'HCL HYDROCHLORIDE SODIUM SOD POTASSIUM POT CALCIUM TARTRATE TART SUCCINATE SUCC BESYLATE MALEATE MESYLATE FUMARATE SULFATE HYDROBROMIDE HBR ACETATE CITRATE PHOSPHATE NITRATE MONONITRATE DINITRATE ER XR XL SR DR EC LA CR CD ODT IR DS HCT MEDOXOMIL CILEXETIL BITARTRATE DIPROPIONATE PROPIONATE FUROATE'.split(' ');
export const FORMS = [['TABLET', /\b(TABLETS?|TABS?|TBL|CAPLETS?)\b/], ['CAPSULE', /\b(CAPSU?L?E?S?|CAPS?|SOFTGELS?)\b|胶囊|膠囊/], ['SOLUTION', /\b(SOLUTION|SOLN|SOL)\b/], ['SUSPENSION', /\b(SUSPENSION|SUSP)\b/], ['SYRUP', /\bSYRUP\b/], ['INHALER', /\b(INHALER|HFA|INH)\b/], ['CREAM', /\b(CREAM|CRM)\b|乳膏|药膏|藥膏/], ['OINTMENT', /\b(OINTMENT|OINT)\b|软膏|軟膏/], ['GEL', /\bGEL\b/], ['EYE DROPS', /\b(OPHTH\w*|EYE DROPS?)\b/], ['PATCH', /\b(PATCH(ES)?)\b/], ['PEN', /\b(PEN|KWIKPEN|FLEXPEN)\b/], ['VIAL', /\bVIAL\b/], ['POWDER', /\bPOWDER\b/], ['SUPPOSITORY', /\bSUPPOSITOR(Y|IES)\b/]];
const SIGW = 'TAKE GIVE INHALE INJECT APPLY INSTILL USE PLACE CHEW DISSOLVE SWALLOW TABLET TABLETS TAB TABS CAPSULE CAPSULES CAP CAPS CAPLET CAPLETS SOFTGEL SOFTGELS PILL PILLS PUFF PUFFS DROP DROPS SPRAY SPRAYS UNIT UNITS ML BY MOUTH ORALLY ONCE TWICE THREE FOUR FIVE SIX TWO ONE HALF TIMES TIME DAILY DAY DAYS A EVERY EACH MORNING EVENING NIGHT NIGHTLY BEDTIME AT IN THE AND WITH WITHOUT MEALS MEAL FOOD BREAKFAST LUNCH DINNER SUPPER HOURS HOUR AS NEEDED FOR PAIN BEFORE AFTER OTHER WEEK WEEKLY MONTH QAM QPM QHS BID TID QID PRN PO QD OR TO NOON UNDER TONGUE INTO EYE EYES EAR EARS NOSTRIL NOSTRILS NOSE SKIN AFFECTED AREA AREAS UNTIL FINISHED GONE THIN LAYER TOPICALLY EXTERNALLY CREAM SUBCUTANEOUSLY EMPTY STOMACH OF WATER FULL GLASS DIRECTED FEVER COUGH ANXIETY SLEEP NAUSEA ALLERGIES ITCHING CONSTIPATION HEADACHE WHEEZING SHORTNESS BREATH CHEST LEFT RIGHT BOTH EVERYDAY'.split(' ');
const SIGSET = new Set(SIGW);
export const lev = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return p[b.length]; };
// 数字里的 O/I/L 还原成 0/1
export function fixDigits(t) {
  return t.toUpperCase().replace(/(?<![A-Z\d])[\dOILSB|]{1,5}(?= ?(MG|MCG)(?![A-Z]*[AEIOU][A-Z]*N))/g, m => /[\dO]/.test(m) ? m.replace(/O/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5').replace(/B/g, '8') : m).replace(/(MG|MCG|ML|%)(?=(TAB|CAP|CREAM|CRM|SOL|SUSP|OINT|GEL|ER|DR|XR|SR|INH|LOTION|DROP)[A-Z]*)/g, '$1 ').replace(/([A-Z]{4})(\d+(?:\.\d+)? ?(?:MG|MCG|%))/g, '$1 $2').replace(/[，]/g, ',').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[：]/g, ':')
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
export function setOfficial(d) { SQ = null; OFFI = new Map(Object.entries(d || {})); const own = new Set(OFFI.keys()); for (const [k, v] of [...OFFI]) { const b = bare(k); if (b.length > 3 && b !== k && !own.has(b)) OFFI.set(b, [...new Set([...(OFFI.get(b) || '').split('|'), ...String(v).split('|')])].filter(Boolean).join('|')); } /* 短名包含各种盐类的全部规格 */ BYLEN = []; for (const k of OFFI.keys()) if (k.length > 5) (BYLEN[k.length] ??= []).push(k); }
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
const squeeze = s => s.toUpperCase().replace(/[^A-Z]/g, ''); let SQ = null;
// 在一行里直接找药名，不怕空格丢失、前面有 Qty、后面被瓶身挡住。返回 {name, weak}
export function spot(line) {
  const bl = Object.keys(BRAND).find(b => new RegExp(`(FOR|FO[RP]|GENERI\\w*)\\W*${b}|^\\W*${b}\\W*$`).test(line)); if (bl && !/\d ?(MG|MCG)/.test(line)) return { name: BRAND[bl], raw: bl, how: 'exact', weak: false, brand: true };
  if (/(GENERIC|SUBSTITUTE\w*|EQUIV\w*) ?FOR/.test(line)) return null; const q = squeeze(line.replace(/0/g, 'O').replace(/1(?=[A-Z])/g, 'I')); if (q.length < 6) return null;
  SQ ??= DRUGS.map(d => [squeeze(d), d]).filter(x => x[0].length > 5); let b = null; for (const [k, d] of SQ) if (k.length > (b ? b.k.length : 0) && q.includes(k)) b = { k, name: d, weak: k.length < 7 };
  if (!b || b.k.length < 8) for (const n of OFFI.keys()) { const k = squeeze(n); if (k.length > 7 && k.length > (b ? b.k.length : 0) && !/\d/.test(n) && q.includes(k)) b = { k, name: n, weak: true }; }
  if (!b) return null; let rest = q.slice(q.indexOf(b.k) + b.k.length), tail = ''; for (let go = true; go;) { go = false; for (const s of [...SALT].sort((x, y) => y.length - x.length)) if (rest.startsWith(s) && (s.length > 2 || new RegExp(`(^|[^A-Z])${s}([^A-Z]|$)`).test(line)) && !b.name.endsWith(s)) { tail += ' ' + s; rest = rest.slice(s.length); go = true; break; } }
  return { name: b.name + tail, raw: b.name + tail, how: 'exact', weak: b.weak, cue: /Q[TY]|\d ?(MG|MCG|ML|%)|TAB|CAP|CREAM|OINT/.test(line) || !!tail };
}
// 是不是某个药名的开头或结尾（至少 4 个字母）
const fragOf = f => f.length >= 4 && DRUGS.some(d => { const q = squeeze(d); return q.length > f.length && (q.endsWith(f) || q.startsWith(f)); });
export const STR = /(\d[\d,]*(?:\.\d+)?(?:\s?(?:MG|MCG))?(?:\s?[-\/]\s?\d+(?:\.\d+)?)?)\s?(MG|MCG|GM?|UNITS?|IU|%|MEQ)(?![A-Z])(\s?\/\s?\d*(?:\.\d+)?\s?ML)?/;
export const VERB = /^(\W|\d\W)*(TAKE|GIVE|INHALE|INJECT|APPLY|INSTILL|USE|PLACE|CHEW|DISSOLVE|SWALLOW)\b/;
export const NOT = /\b(QTY|REFILL|EACH|CONTAINS?|WARNING|DO NOT|DATE|FILLED|DISCARD|EXP|MFR|NDC|LOT|DR|PRESCRIBER|PATIENT|DOB|STREET|AVE|COUNT|FICTIONAL|MAXIMUM|DAILY|MOUTH|ONLY|SUITE|ROAD|INC|LLC|FEDERAL LAW)\b/;
export const RX = /\bR ?X? ?(?:#|NO\.?|NUMBER|NUM|:)+ ?:? ?([A-Z]{0,5}-?\d[\d-]{3,})/;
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
  const o = { dose: '', frequency: '', route: '', prn: '', note: '' }, up = unglue(raw).replace(/\bPER MOUTH\b/gi, 'BY MOUTH').replace(/^(\W*(?:TAKE |GIVE )?(?:\d+(?:\/\d+)?|ONE|TWO|HALF)) (?=(?:P\.?O\.?|BY MOUTH)(?![A-Z]))/i, '$1 PILL ').replace(/\bTAB(?:LET)?(S?) ?(?:[\/|IL1]|OR)? ?CAP(?:SULE)?S?\b/g, 'PILL$1'), s = words(up.replace(/\([^)]*\)/g, ' ').replace(/\b[\d.,]+ ?(MG|MCG) TOTAL\b/g, ' ')).replace(/(\d) and (a )?(1\/2|1\/4|3\/4)/g, '$1 $3').replace(/(\d)-(1\/2|1\/4|3\/4)\b/g, '$1 $2'); if (!s) return o;
  o.route = /by mouth|orally|\bpo\b/.test(s) ? 'oral' : /under (the |your )?tongue|sublingual/.test(s) ? 'sublingual' : /\binhale|puff/.test(s) ? 'inhalation' : /\beyes?\b/.test(s) ? 'ophthalmic' : /\bears?\b/.test(s) ? 'otic' : /nostril|\bnose\b|nasal/.test(s) ? 'nasal' : /subcutaneous|under the skin|\bsubq\b/.test(s) ? 'subcutaneous' : /\bapply\b.*(skin|area|topical)|topically/.test(s) ? 'topical' : '';
  // 次数被瓶身挡住（“...REE TIMES A DAY”“...ICE DAILY”）时留空，绝不当成每天一次
  const s1 = s.replace(/(^|\S+ )(times? |imes |mes )?(a day|per day|daily)\b/g, (m, a, b, d) => { const w = a.trim(); if (b) return /^[\d-]+$/.test(w) ? m : a + ' '; return !w || /^[\d-]+$/.test(w) || SIGSET.has(w.toUpperCase()) && w !== 'a' ? m : a + ' '; });
  let c = canonFreq(s1); const pr = c.match(/as needed(?: for ([a-z ,\/]+))?/); if (pr) { o.prn = (pr[1] || '').trim(); }
  const F = '(?:(?:every other day|every \\d+ days|weekly) (?:at bedtime|every morning|every evening)|\\d(?:-\\d)? times daily|every \\d+(?:-\\d+)? hours|every other day|every \\d+ days|\\d times (?:a|per) week|weekly|every morning and (?:every evening|at bedtime)|every morning|every evening|at bedtime|at noon|daily)', A = `${AMT}(?: ?(?:-|to|or) ?${AMT})? ?(?:${UNITS})\\b`;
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
const TS = { 後: '后', 飯: '饭', 為: '为', 處: '处', 虑: '处', 慮: '处', 兩: '两', 藥: '药', 膠: '胶', 時: '时', 顆: '颗', 點: '点', 週: '周', 個: '个', 單: '单', 塗: '涂', 癢: '痒', 噴: '喷', 隨: '随', 殺: '杀', 囊: '囊' }, CN = { 半: '1/2', 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const ZU = { 粒: 'pill', 颗: 'pill', 丸: 'pill', 片: 'tablet', 胶囊: 'capsule', 包: 'packet', 滴: 'drop', 喷: 'spray', 吸: 'puff', 毫升: 'ml', 单位: 'unit', 贴: 'patch' }, ZP = [['安眠|助眠|失眠', 'sleep'], ['止痛|疼痛', 'pain'], ['止咳|咳嗽', 'cough'], ['止痒', 'itching'], ['过敏', 'allergies'], ['头晕', 'dizziness'], ['恶心|止吐', 'nausea'], ['便秘|通便', 'constipation'], ['焦虑', 'anxiety'], ['气喘|哮喘', 'wheezing'], ['发烧|退烧', 'fever']];
export const isZh = t => /[\u4e00-\u9fff]/.test(t);
export function parseZh(raw, form = '') {
  let s = String(raw).replace(/[\u4e00-\u9fff]/g, c => TS[c] || c).replace(/\s+/g, ''); const o = { dose: '', frequency: '', route: '', prn: '', note: '' }, N = '([\\d.\\/]+|[半一二两三四五六七八九十])', num = x => String(CN[x] ?? x); let m;
  const f = []; if (m = s.match(new RegExp(`(?:每天|每日|每曰|一天|一日|日).{0,8}?${N}(?:[-~至到]${N})?次`))) f.push(num(m[1]) === '1' && !m[2] ? 'daily' : `${num(m[1])}${m[2] ? '-' + num(m[2]) : ''} times daily`); else if (m = s.match(new RegExp(`每(?:隔)?${N}(?:[-~至到]${N})?(?:个)?(?:小时|钟头)`))) f.push(`every ${num(m[1])}${m[2] ? '-' + num(m[2]) : ''} hours`); else if (/隔[日天]/.test(s)) f.push('every other day'); else if (/每(周|星期|礼拜)(一次|1次)|一周一次/.test(s)) f.push('weekly');
  const day = !f.length || f[0] === 'daily'; if (day && /早晚(各|饭|餐|服|一)/.test(s)) f.splice(0, 9, 'every morning and every evening'); else if (day && /睡前|临睡/.test(s)) f.splice(0, 9, 'at bedtime'); else if (day && /每晚|晚上/.test(s)) f.splice(0, 9, 'every evening'); else if (day && /每早|早上|早晨|清晨/.test(s)) f.splice(0, 9, 'every morning'); else if (!f.length && /每[日天](口?服|吃|用|搽|涂|抹|喷|滴)/.test(s) && !/每[日天][^片粒颗丸]*[\d一二两三四五六]$/.test(s)) f.push('daily'); // “每天3”后半被挡住时不当成每天一次
  o.frequency = f[0] || ''; if (/需要时|必要时|需时|有需要|痛时|疼时/.test(s)) { o.frequency = (o.frequency + ' as needed').trim(); const p = ZP.find(([r]) => new RegExp(r).test(s)); if (p) o.prn = p[1]; }
  const all = [...s.matchAll(new RegExp(`(?:每次|一次|各|服用?|吃|用)?${N}(?:[-~至到]${N})?(粒|颗|丸|片|胶囊|包|滴|喷|吸|毫升|单位|贴)`, 'g'))].filter(x => !/^0*$/.test(x[1]) && x[2] !== '0').map(x => { let u = ZU[x[3]]; if (u === 'pill') u = /CAPS/i.test(form) ? 'capsule' : /TAB/i.test(form) ? 'tablet' : 'pill'; const a = num(x[1]), b = x[2] ? num(x[2]) : ''; return `${a}${b ? '-' + b : ''} ${u}${(b || a) > 1 && u !== 'ml' ? (u === 'patch' ? 'es' : 's') : ''}`; }); if (new Set(all).size === 1) o.dose = all[0]; else if (all.length) o.note = '标签写了多个用量，请看照片填写';
  o.route = /滴眼|眼药|入眼|双眼|左眼|右眼/.test(s) ? 'ophthalmic' : /滴耳|入耳/.test(s) ? 'otic' : /喷鼻|鼻孔|滴鼻/.test(s) ? 'nasal' : /外用|搽|涂|抹|患.{0,1}[处部]|敷/.test(s) ? 'topical' : /舌下/.test(s) ? 'sublingual' : /吸入|[一二两三四1-4]吸/.test(s) ? 'inhalation' : /皮下|注射/.test(s) ? 'subcutaneous' : /口服|服|吃/.test(s) ? 'oral' : '';
  if (!o.note) o.note = [[/[饭餐]后/, 'after meals'], [/[饭餐]前/, 'before meals'], [/随[饭餐]|[和与同]食物|[饭餐][中时]/, 'with meals'], [/空腹/, 'on an empty stomach'], [/服完|用完/, 'until finished']].filter(([r]) => r.test(s)).map(x => x[1]).join(', '); return o;
}
function readBottle(g, lib) {
  const L = g.map(p => ({ ...p, u: fixDigits(p.t) })), o = { name: '', how: '', raw: '', strength: '', form: '', dose: '', frequency: '', route: '', prn: '', note: '', pharmacy: '', phone: '', rx: '', sig: '' }, used = new Set(); let zhp = '';
  L.forEach((l, i) => { const t = l.u, r = t.match(RX); if (r && !o.rx) { o.rx = r[1]; used.add(i); } else if (!o.rx && /^\W*\d{6,7}[RN]?$/.test(t)) { o.rx = t.match(/\d+/)[0]; used.add(i); }
    if (/[药藥][房局]|大[药藥]/.test(l.t)) { zhp ||= l.t.replace(/[^\u4e00-\u9fff].*$/, '').trim(); used.add(i); }
    if (!o.pharmacy && /PHARMAC|\bCVS\b|WALGREENS|RITE ?AID|DUANE|WALMART|COSTCO|APOTHECARY|\bDRUGS\b/.test(t)) { o.pharmacy = l.t.replace(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}.*|\d{3}-\d{4}.*/, '').trim(); used.add(i); }
    const ph = t.match(/(?<!\d)\(?\d{3}\)?[-. ]?\d{3}[-. ]\d{4}(?!\d)|(?<!\d)\d{3}-\d{4}(?!\d)/); if (ph && !o.phone && !/NDC|RX/.test(t)) o.phone = ph[0]; });
  // 用法：从 TAKE 等动词开始，往下连续取用法行
  const v = L.findIndex((l, i) => !used.has(i) && VERB.test(unglue(l.u)) && !/DO NOT/.test(l.u)); if (v >= 0) { const s = [L[v].u]; used.add(v); for (let i = v + 1; i < L.length; i++) { const w = unglue(L[i].u).replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean), k = w.filter(x => SIGSET.has(x) || /^\d/.test(x)).length; if (w.length && k / w.length >= .6 && !/QTY|REFILL|\bMG\b.*(TAB|CAP)/.test(L[i].u) && w.some(x => SIGSET.has(x))) { s.push(L[i].u); used.add(i); } else if (s.length > 4 || k / (w.length || 1) < .3) break; } o.sig = unglue(s.join(' ')); Object.assign(o, parseSig(o.sig)); }
  // 药名：药库里有的优先，其次“名字+规格”的写法
  let best = null, frag = null; L.forEach((l, i) => { if (used.has(i) || isZh(l.t) && !/[A-Z]{6}/.test(l.u)) return; let sp = spot(l.u); if (sp && sp.brand && !o.rx && !/FOR|GENERI/.test(l.u)) sp = null; const t = l.u.replace(/^\W*(?:Q?[TUI]?[YV]?)[:;.,]?\s*\d{1,3}\s*(?=[A-Z]{5})/, '').replace(/^\W+/, '').replace(/(GENERIC|SUBSTITUTE\w*) FOR.*$/, '').trim(), m = t.match(STR); let n = (m ? t.slice(0, m.index) : t.replace(FORMS[0][1], '').replace(FORMS[1][1], '')).replace(/[^A-Z0-9 \/-]/g, ' ').replace(/(?<=[A-Z]{4}.*) (CAPSULES?|CAPS?|TABLETS?|TABS?)\b.*$/, '').replace(/\b(ACTIVE INGREDIENT|PURPOSE|EXTRA STRENGTH|MAXIMUM STRENGTH)\b/g, '').trim(); if (n.replace(/[^A-Z]/g, '').length < 4 && !sp || /@/.test(t)) return;
    let k = lookup(n, lib); if (sp && sp.brand) k = { ...sp }; else if (sp && k.how !== 'alias' && !(k.how === 'exact' && !k.weak && k.name.length >= sp.name.length && !/\d|QTY/.test(k.name)) && (!sp.weak || sp.cue)) k = { ...sp, weak: false }; if (k.how === 'unknown' || k.how === 'unsure') { const core = squeeze(n.replace(new RegExp(`\\b(${SALT.join('|')})\\b`, 'g'), ' ').replace(/N?(CAPSULES?|CAPS?|TABLETS?|TABS?|CREAM|SOLN?|SUSP|OINT|GEL)\b/g, ' ')); if (m && (core.length < 4 || core.length < 10 && fragOf(core))) { frag = { core: core || 'N', m, i, t }; return; } } if ((k.how === 'unknown' || k.how === 'unsure' || k.weak) && (!m || NOT.test(n) || n.split(' ').length > 5)) return; const sc = ({ alias: 5, exact: 5, fixed: 4, unsure: 2, unknown: 1 })[k.how] + (m ? 2 : 0) + (m && m[0].length > 2 ? .5 : 0) - (k.brand ? 3 : 0); if (!best || sc > best.sc) best = { sc, k, m, i, t }; });
  const st = m => m ? (m[1].replace(/\s/g, '').replace(/(\d)(MG|MCG)/, '$1 $2') + ' ' + m[2] + (m[3] || '').replace(/\s/g, '').replace(/(\d)ML/, '$1 mL').replace('/ML', '/mL')).replace(/ GM$/, ' G').replace(/MCG/g, 'mcg').replace(/MG/g, 'mg').replace(/ UNITS?/, ' units').replace(' %', '%').replace(/ G$/, ' g') : '';
  if (!best && frag) { used.add(frag.i); o.frag = frag.core; o.strength = st(frag.m); for (const [n, r] of FORMS) if (r.test(frag.t.replace(/([A-Z])(\d)/g, '$1 $2').replace(/N(?=(CAP|TAB))/, 'N '))) { o.form = n; break; } }
  const qt = L.map(l => l.u.match(/Q[TYI]{1,2}\W{0,2}(\d{1,4})\b/)).find(Boolean), nd = L.map(l => l.u.match(/NDC\W*([\d-]{8,})/)).find(Boolean); o.qty = qt ? qt[1] : ''; o.ndc = nd ? nd[1].replace(/\D/g, '') : '';
  if (best) { used.add(best.i); o.name = best.k.name; o.how = best.k.how; o.raw = best.k.raw; o.strength = st(best.m); if (!o.strength) { const near = L.map((l, i) => [i, l.u.match(STR)]).filter(([i, m]) => m && !used.has(i) && !/QTY|NDC/.test(L[i].u)).sort((a, b) => Math.abs(a[0] - best.i) - Math.abs(b[0] - best.i))[0]; if (near && Math.abs(near[0] - best.i) < 4) o.strength = st(near[1]); }
    const after = best.t + ' ' + (L[best.i + 1] && !used.has(best.i + 1) ? L[best.i + 1].u : ''); for (const [n, r] of FORMS) if (r.test(after.replace(/([a-zA-Z])(\d)/g, '$1 $2'))) { o.form = n; break; } }
  // 中文用法：补上英文没读到的部分；两边写的不同时说明
  const zh = L.filter((l, i) => !used.has(i) && isZh(l.t) && !/^[^\u4e00-\u9fff]*次\W*$/.test(l.t) && !/重[配复複]|[药藥][房局]|医生|醫生/.test(l.t)).map(l => l.t).join(' '); if (/[每服用搽涂塗睡需滴吸次]/.test(zh)) { const c = parseZh(zh, o.form); o.zh = zh; if (c.dose && o.dose && / pills?$/.test(c.dose)) c.dose = ''; const dif = ['dose', 'frequency'].filter(k => c[k] && o[k] && c[k].replace(/s$/, '') !== canonFreq(o[k]).replace(/s$/, '')); for (const k of ['dose', 'frequency', 'route', 'prn', 'note']) if (!o[k] && c[k]) o[k] = c[k]; if (dif.length) o.note = `标签中英文写法不同，中文是 ${dif.map(k => c[k]).join('，')}`; }
  if (!o.pharmacy) o.pharmacy = zhp;
  const z = g.length ? { x0: Math.min(...g.map(p => p.x0)), x1: Math.max(...g.map(p => p.x1)), y0: Math.min(...g.map(p => p.y0)), y1: Math.max(...g.map(p => p.y1)) } : {}; return Object.assign(o, { box: z });
}
export function parsePhoto(lines, lib = {}) {
  const many = parseProfile(lines, lib) || parseTable(lines, lib) || parseList(lines, lib); if (many) return many; // 一张纸上很多种药
  let G = cluster(lines), R = G.map(g => readBottle(g, lib)); const core = R.map(r => !!r.name || !!r.rx || !!r.frag), dist = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1) + Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  // 零散的文字并入最近的一瓶；离得远又有用法的单独留一条
  let ch = false; G.forEach((g, i) => { if (core[i]) return; let b = -1; G.forEach((_, j) => { if (core[j] && (b < 0 || dist(R[i].box, R[j].box) < dist(R[i].box, R[b].box))) b = j; }); if (b < 0) return; const h = g[0].h; if (dist(R[i].box, R[b].box) < 3 * h && !(R[i].sig && R[b].sig)) { G[b] = G[b].concat(g).sort((p, q) => Math.abs(p.y - q.y) < .5 * p.h ? p.x - q.x : p.y - q.y); G[i] = null; ch = true; } });
  // 用法行距很宽，后半句（如 MOUTH ONCE DAILY）被分到下一堆：接上后读得出频次、用量又没变，才算
  if (G.some(g => !g)) { G = G.filter(Boolean); R = G.map(g => readBottle(g, lib)); }
  for (let i = 0; i < G.length; i++) { const r = R[i]; if (!r.sig || !r.dose || r.frequency) continue; const h = G[i][0].h, j = R.map((q, n) => [q.box.y0 - r.box.y1, n]).filter(([d, n]) => n !== i && d > -h && d < 3.5 * h && !R[n].name && !R[n].rx && !R[n].frag && !R[n].sig && Math.min(r.box.x1, R[n].box.x1) - Math.max(r.box.x0, R[n].box.x0) > h).sort((a, b) => a[0] - b[0])[0]; if (!j) continue;
    const g = G[i].concat(G[j[1]]).sort((p, q) => Math.abs(p.y - q.y) < .5 * p.h ? p.x - q.x : p.y - q.y), n = readBottle(g, lib); if (n.frequency && n.dose === r.dose && n.name === r.name) { G[i] = g; R[i] = n; G.splice(j[1], 1); R.splice(j[1], 1); i = -1; } }
  ch = false;
  // 只有处方号、没有药名的一堆，紧挨着只有药名的一堆 → 同一瓶上下两块
  if (ch) { G = G.filter(Boolean); R = G.map(g => readBottle(g, lib)); }
  for (let i = 0; i < R.length; i++) for (let j = 0; j < R.length; j++) if (i !== j && R[i] && R[j] && R[i].name && !R[i].rx && !R[i].sig && !R[j].name && dist(R[i].box, R[j].box) < 4 * G[i][0].h && Math.min(R[i].box.x1, R[j].box.x1) > Math.max(R[i].box.x0, R[j].box.x0)) { const a = R[i], b = R[j]; for (const k in b) if (!a[k]) a[k] = b[k]; R[j] = null; }
  return R.filter(r => r && (r.name || (r.sig || r.zh) && (r.dose || r.frequency) || r.rx || r.frag)).sort((a, b) => a.box.x0 - b.box.x0);
}
// ---- 多张照片合并 ----
export const FIELDS = ['name', 'strength', 'form', 'dose', 'frequency', 'route', 'prn', 'pharmacy', 'phone'];
const k = s => String(s || '').toUpperCase().replace(/[\s,.-]+/g, ''), eq = (a, b) => !a || !b || k(a) === k(b);
export function canMerge(it, e, photo = 0) {
  if (e.list && it.photos.includes(photo)) return false; // 清单上写了两行就是两条
  const same = f => f === 'dose' ? !it.dose || !e.dose || count(it.dose) === count(e.dose) : eq(it[f], e[f]), rx = e.rx && it.rx.includes(e.rx); if (it.solo) return false;
  if (!e.name || !it.name) return !!rx && same('strength') && same('dose') && same('frequency'); if (k(it.name) !== k(e.name)) return false;
  if (rx) return same('strength') && same('form'); return ['strength', 'form', 'dose', 'frequency'].every(same);
}
export function addEntry(items, e, photo, mk, seg = {}) {
  if (!e.list && !e.name && !e.rx && !e.strength && !(seg[photo] && seg[photo] !== seg[photo - 1])) { // 只看到用法：和上一张照片里那瓶完全一样，就算同一瓶（不带入任何新内容）
    const p = items.filter(i => i.photos.some(x => x === photo - 1) && k(i.dose) === k(e.dose) && k(i.frequency) === k(e.frequency)); if (p.length === 1) { p[0].photos.push(photo); p[0].same = photo; return p[0]; } }
  let c = items.filter(i => canMerge(i, e, photo)); const exact = c.filter(i => e.rx && i.rx.includes(e.rx) || i.strength && k(i.strength) === k(e.strength) && k(i.dose) === k(e.dose) && k(i.frequency) === k(e.frequency)); if (exact.length) c = exact.slice(0, 1);
  if (c.length !== 1) { const it = { ...mk(), rx: e.rx ? [e.rx] : [], photos: [photo], src: [e], edited: {}, conflict: {}, how: e.how, raw: e.raw, note: e.note, stores: e.pharmacy ? [e.pharmacy] : [] }; for (const f of FIELDS) it[f] = e[f] || ''; items.push(it); return it; }
  const it = c[0], sameRx = e.rx && it.rx.includes(e.rx), mix = e.pharmacy && it.pharmacy && isZh(e.pharmacy) !== isZh(it.pharmacy); // 同一处方号，或一张读到中文店名、一张读到英文店名，都算同一家
  if (mix && !it.edited.pharmacy && isZh(it.pharmacy)) { it.stores = it.stores.map(s => s === it.pharmacy ? e.pharmacy : s); it.pharmacy = e.pharmacy; } if (!it.stores.length && e.pharmacy) it.stores = [e.pharmacy];
  for (const f of FIELDS) { if (!it[f] && !it.edited[f] && e[f]) it[f] = e[f]; else if (f === 'dose' && e.dose && it.dose && count(it.dose) === count(e.dose)) { if (/pill/.test(it.dose) && !it.edited.dose) it.dose = e.dose; } else if (e[f] && f !== 'pharmacy' && f !== 'phone' && !eq(it[f], e[f]) && !it.edited[f]) it.conflict[f] = e[f]; }
  if (!it.edited.dose) it.dose = unitBy(it.dose, it.form);
  if (!it.how) { it.how = e.how; it.raw = e.raw; } if (!it.note) it.note = e.note; if (e.rx && !it.rx.includes(e.rx)) it.rx.push(e.rx); if (!it.photos.includes(photo)) it.photos.push(photo); if (e.pharmacy && !sameRx && !mix && !it.stores.some(s => eq(s, e.pharmacy) || lev(k(s), k(e.pharmacy)) < 3)) it.stores.push(e.pharmacy); it.src.push(e); return it;
}

// ---- 同一瓶的不同侧面合成一条 ----
const base = n => { const w = letters(n).replace(/-/g, ' ').split(' '); const t = []; while (w.length > 1 && SALT.includes(w[w.length - 1])) t.unshift(w.pop()); const b = w.join(' '); return [BRAND[b] || b, t.join(' ')]; };
export function sameName(a, b) { const [x, s] = base(a), [y, t] = base(b); return x === y && (!s || !t || s === t || s.startsWith(t) || t.startsWith(s)); }
const count = d => String(d || '').toLowerCase().replace(/\b(tablets?|tabs?|caplets?|capsules?|caps?|pills?|softgels?)\b/g, '*').replace(/\s+/g, ''), zhn = s => String(s || '').replace(/[\u4e00-\u9fff]/g, c => TS[c] || c).replace(/[一二两三四五六七八九]/g, c => CN[c]).toUpperCase().replace(/[^A-Z0-9\u4e00-\u9fff]/g, '');
function common(a, b) { let best = 0; for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) { let n = 0; while (i + n < a.length && a[i + n] === b[j + n] && n < 40) n++; if (n > best) best = n; } return best; }
const part = (a, b) => a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a));
// 药名只露出一截、又读错一两个字母：和完整药名的开头或结尾差不多
const tailLike = (f, full) => { const q = squeeze(base(full)[0]), n = f.length; if (n < 4 || n > q.length - 2) return false; const d = Math.max(1, Math.floor(n / 4)); return lev(f, q.slice(-n)) <= d || lev(f, q.slice(0, n)) <= d; };
const bit = i => i.name && i.how === 'unknown' && !i.edited.name ? squeeze(base(i.name)[0]) : '';
// 返回 0 表示不是同一瓶；分数越高证据越多。seg：拍照时点过“下一瓶”的分组
export function alike(a, b, seg = {}) {
  if (a.solo || b.solo || a.photos.some(p => b.photos.includes(p)) || !a.src.length || !b.src.length) return 0; const T = i => i.src.map(e => zhn(e.zh)).join('|').slice(0, 300), E = i => i.src.map(e => zhn(e.sig)).join('|').slice(0, 300), one = i => i.src.every(e => (e.of || 1) === 1), frags = i => i.src.map(e => e.frag).filter(f => f && f.length > 3);
  const cutName = a.name && b.name && !sameName(a.name, b.name); if (cutName && !(bit(a) && tailLike(bit(a), b.name) || bit(b) && tailLike(bit(b), a.name))) return 0; const mm = [mg(a.strength), mg(b.strength)]; if (a.strength && b.strength && k(a.strength) !== k(b.strength) && !(mm[0] === mm[1])) return 0; if (!eq(a.form, b.form)) return 0; if (a.dose && b.dose && count(a.dose) !== count(b.dose)) return 0; if (!eq(a.frequency, b.frequency) || !eq(a.route, b.route)) return 0;
  const rxs = a.rx.some(x => b.rx.some(y => part(x, y))); if (!rxs && a.rx.some(x => x.length > 5) && b.rx.some(x => x.length > 5)) return a.name && b.name && a.strength && b.strength && count(a.dose) === count(b.dose) && k(a.frequency) === k(b.frequency) ? 2 : 0; // 处方号不同：只有完全相同的药才算一条
  const ndc = a.src.some(x => x.ndc && b.src.some(y => y.ndc && part(x.ndc, y.ndc))), nm = a.name && b.name && !cutName, fg = [[a, b], [b, a]].some(([x, y]) => x.name && frags(y).some(f => { const q = squeeze(base(x.name)[0]); return q.endsWith(f) || q.startsWith(f); })); if (!fg && [[a, b], [b, a]].some(([x, y]) => x.name && frags(y).some(f => !tailLike(f, x.name)))) return 0;
  const sa = [...new Set(a.photos.map(p => seg[p]).filter(Boolean))], sb = [...new Set(b.photos.map(p => seg[p]).filter(Boolean))], ss = sa.some(x => sb.includes(x)) && one(a) && one(b), split = sa.length && sb.length && !sa.some(x => sb.includes(x)), near = !split && one(a) && one(b) && Math.min(...a.photos.flatMap(p => b.photos.map(q => Math.abs(p - q)))) <= 1;
  const sig = common(T(a), T(b)) >= 4 || common(E(a), E(b)) >= 10, use = a.dose && b.dose && a.frequency && b.frequency, hard = rxs || ndc || nm || fg || ss; if (!hard && !(near && (sig || use))) return 0;
  return (rxs ? 4 : 0) + (ndc ? 3 : 0) + (ss ? 3 : 0) + (nm ? 2 : 0) + (fg ? 2 : 0) + (near ? 1 : 0) + (sig ? 1 : 0) + (use ? 1 : 0) + (a.src.some(x => x.qty && b.src.some(y => y.qty === x.qty)) ? 1 : 0);
}
// ---- 拍照时按过“下一瓶”：同一组照片就是同一瓶，直接合成一条 ----
// 例外只有几种：这组里有药单；手工拆开过或说过不是同一种；读到两种确实不同的药（多半是忘了按“下一瓶”）
const sure = i => i.name && (i.edited.name || i.how === 'exact' || i.how === 'alias' || i.how === 'fixed' && i.strength), whole = i => i.name && i.strength && i.dose && i.frequency, longRx = i => i.rx.filter(x => x.length > 5);
const nearName = (a, b) => { const x = squeeze(base(a)[0]), y = squeeze(base(b)[0]); return tailLike(x, b) || tailLike(y, a) || lev(x, y) <= Math.max(1, Math.floor(Math.min(x.length, y.length) / 3)); };
function clash(a, b) {
  const X = longRx(a), Y = longRx(b), rxOff = X.length && Y.length && !X.some(x => Y.some(y => part(x, y) || lev(x, y) < 3)); if (rxOff && a.photos.some(p => b.photos.includes(p))) return true; // 一张照片里有两个处方号，就是两瓶
  if (a.name && b.name && !sameName(a.name, b.name)) return !!(sure(a) && sure(b) || whole(a) && whole(b) && !nearName(a.name, b.name));
  return !!(rxOff && a.name && b.name && a.strength && b.strength && k(a.strength) !== k(b.strength) && mg(a.strength) !== mg(b.strength));
}
function groupUp(items, seg, apart, out) {
  for (const i of items) delete i.mixed; const byG = {}; for (const p in seg) if (seg[p]) (byG[seg[p]] ??= []).push(+p);
  for (const g in byG) {
    const all = items.filter(i => i.photos.some(p => byG[g].includes(p))); if (all.length < 2 || all.some(i => (i.src || []).some(e => e.list))) continue; const M = all.filter(i => !i.solo); if (M.length < 2) continue;
    let bad = false; M.forEach((a, n) => M.slice(n + 1).forEach(b => { if (apart[[a.id, b.id].sort((x, y) => x - y).join('-')] || clash(a, b)) bad = true; })); if (bad) { M.forEach(i => { i.mixed = byG[g].filter(p => M.some(x => x.photos.includes(p))); }); continue; }
    const rank = i => (Object.keys(i.edited).length ? 100 : 0) + (i.edited.name ? 50 : 0) + (sure(i) ? 20 : i.name ? 5 : 0) + (i.up ? 10 : 0) + (i.strength ? 1 : 0), S = [...M].sort((a, b) => rank(b) - rank(a) || a.photos[0] - b.photos[0]), t = S[0], vals = {};
    // 每一项取读到次数最多的；和药名在同一张上读到的、官方清单里有的规格优先。另外的写法留在卡片上请人看
    for (const f of FIELDS) { const same = (x, y) => f === 'dose' ? count(x) === count(y) : f === 'strength' ? k(x) === k(y) || mg(x) === mg(y) : k(x) === k(y), L = []; const put = (v, w) => { if (!v) return; const o = L.find(z => same(z.v, v)); if (o) { o.w += w; if (/pill/.test(o.v) && !/pill/.test(v)) o.v = v; } else L.push({ v, w }); };
      if (f === 'name' || f === 'pharmacy' || f === 'phone') continue; for (const i of S) { put(i[f], i.edited[f] ? 1000 : .5); for (const e of i.src) put(e[f], 1 + (e.name && sameName(e.name, t.name) ? .5 : 0)); } if (f === 'strength') for (const o of L) if (t.name && strengthsOf(t.name).some(x => k(x) === k(o.v) || mg(x) === mg(o.v))) o.w += 2; vals[f] = L.sort((a, b) => b.w - a.w); }
    for (const b of S.slice(1)) {
      if (b.name && t.name && sameName(b.name, t.name) && !t.edited.name && base(b.name)[1].length > base(t.name)[1].length) { t.name = b.name; t.how = b.how; t.raw = b.raw; } else if (b.name && !t.name) { t.name = b.name; t.how = b.how; t.raw = b.raw; } else if (b.name && !sameName(b.name, t.name) && !nearName(b.name, t.name)) t.conflict.name = b.name;
      for (const f of ['pharmacy', 'phone']) if (!t[f] && b[f]) t[f] = b[f]; if (!t.note) t.note = b.note; for (const f in b.edited) t.edited[f] ||= b.edited[f]; t.photos = [...new Set([...t.photos, ...b.photos])].sort((x, y) => x - y); t.rx = [...new Set([...t.rx, ...b.rx])].filter((x, n, l) => !l.some(y => y !== x && y.includes(x))); t.src.push(...b.src); t.also = [...new Set([...(t.also || []), ...(b.also || []), b.uid].filter(Boolean))]; t.guess = undefined;
      items.splice(items.indexOf(b), 1); out.push([t, b]);
    }
    for (const f in vals) { const [x, y] = vals[f]; if (x) t[f] = x.v; if (y && !t.edited[f]) t.conflict[f] = y.v; else delete t.conflict[f]; } t.dose = unitBy(t.dose, t.form); t.stores = t.pharmacy ? [t.pharmacy] : [];
  }
}
// 反复把最像的两条合成一条；一条同时像两种互相矛盾的药时，不合并
export function consolidate(items, seg = {}, apart = {}) {
  const out = []; groupUp(items, seg, apart, out); for (; ;) {
    const P = []; for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const s = alike(items[i], items[j], seg); if (s > 0) P.push([s, items[i], items[j]]); } P.sort((x, y) => y[0] - x[0]);
    const go = P.find(([s, a, b]) => !P.some(([t, c, d]) => { const x = a === c || a === d ? a : b === c || b === d ? b : null; if (!x || t < s - 1 || c === a && d === b) return false; const y = x === a ? b : a, z = x === c ? d : c; return z !== y && !alike(y, z, seg); })); if (!go) return out;
    let [, a, b] = go; const rank = i => (bit(i) ? -5 : 0) + (Object.keys(i.edited).length ? 100 : 0) + (i.up ? 10 : 0) + (i.name ? 1 : 0); if (rank(b) > rank(a)) [a, b] = [b, a]; const hard = a.name && b.name && sameName(a.name, b.name) || a.rx.some(x => b.rx.some(y => part(x, y)));
    if (a.name && b.name && !a.edited.name && base(b.name)[1].length > base(a.name)[1].length) { a.name = b.name; a.how = b.how; a.raw = b.raw; } if (!a.name && b.name) { a.how = b.how; a.raw = b.raw; }
    for (const f of FIELDS) if (!a[f] && !a.edited[f] && b[f]) { a[f] = b[f]; if (b.edited[f]) a.edited[f] = true; } if (/pill/.test(a.dose) && /pill/.test(b.dose) === false && b.dose) a.dose = b.dose; a.dose = unitBy(a.dose, a.form); if (!a.note) a.note = b.note; for (const f in b.conflict) a.conflict[f] ??= b.conflict[f];
    if (!hard) a.guess = [...new Set([...(a.guess || []), ...(b.photos.length <= a.photos.length ? b.photos : a.photos)])].sort((x, y) => x - y); a.photos = [...new Set([...a.photos, ...b.photos])].sort((x, y) => x - y); a.rx = [...new Set([...a.rx, ...b.rx])].filter((x, i, l) => !l.some(y => y !== x && y.includes(x))); a.src.push(...b.src); a.also = [...new Set([...(a.also || []), ...(b.also || []), b.uid].filter(Boolean))];
    if (a.pharmacy && b.pharmacy && isZh(a.pharmacy) && !isZh(b.pharmacy) && !a.edited.pharmacy) a.pharmacy = b.pharmacy; const rx1 = a.rx.length < 2; if (rx1) a.stores = a.pharmacy ? [a.pharmacy] : []; else for (const t of b.stores) if (isZh(t) === isZh(a.pharmacy) && !a.stores.some(u => lev(k(u), k(t)) < 3)) a.stores.push(t);
    items.splice(items.indexOf(b), 1); out.push([a, b]);
  }
}
export function unitBy(dose, form) { const u = /CAPS/i.test(form) ? 'capsule' : /TAB/i.test(form) ? 'tablet' : ''; return u ? String(dose || '').replace(/pill(s?)/, u + '$1') : dose; }

// ---- 查药名：自己的药库 + 内置清单 + 美国官方药名库，拼错一两个字母也能找到 ----
const nk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
export const strengthsOf = name => { const n = nk(name), v = OFFI.get(n) ?? OFFI.get(bare(n)) ?? ''; return v.split('|').filter(Boolean); };
export function findDrugs(text, lib = {}, max = 20) {
  const q = nk(text); if (q.length < 2) return []; const seen = new Map(), rate = (n, own) => { let r = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(' ' + q) ? 2 : q.length > 2 && n.includes(q) ? 3 : 9; if (r < 9 || own) { const o = seen.get(n); if (!o || r < o.r) seen.set(n, { r, own }); } };
  const own = Object.values(lib), offs = [...OFFI.keys()]; for (const d of own) rate(nk(d.name), true); for (const n of DRUGS) if (!seen.has(nk(n))) rate(nk(n), false); for (const n of offs) if (!seen.has(n)) rate(n, false);
  for (const d of own) if ((d.aliases || []).some(a => nk(a).startsWith(q))) seen.set(nk(d.name), { r: 1, own: true, note: '误读写法' }); for (const [b, g] of Object.entries(BRAND)) if (b.startsWith(q)) { const o = seen.get(g); if (!o || o.r > 1) seen.set(g, { r: 1, own: !!o?.own, note: `商品名 ${b}` }); }
  if ([...seen.values()].filter(x => x.r < 9).length < 6 && q.length > 3) { const lim = q.length > 7 ? 2 : 1, near = n => { let b = 9; for (const w of [n, ...n.split(' ').slice(1)]) for (const k of [q.length - 1, q.length, q.length + 1]) if (w.length >= q.length - 1 && w[0] === q[0]) b = Math.min(b, lev(q, w.slice(0, k))); return b; }; for (const n of new Set([...own.map(d => nk(d.name)), ...DRUGS.map(nk), ...offs])) { const o = seen.get(n); if (o && o.r < 9) continue; const d = near(n); if (d <= lim) seen.set(n, { r: 3 + d, own: !!o?.own, note: '相近的拼写' }); } }
  return [...seen].filter(([, x]) => x.r < 9).sort((a, b) => a[1].r - b[1].r || b[1].own - a[1].own || a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1)).slice(0, max).map(([key, x]) => ({ key, own: !!x.own, note: x.note || '', strengths: strengthsOf(key) }));
}

// ---- 补全：剂型、途径，以及清单没写频次时的默认 QD。只补空白；合并比较前先拿掉，免得和标签写的打架 ----
export const unfill = i => { for (const f in i.auto || {}) if (!i.edited[f]) i[f] = ''; i.auto = {}; };
export function fill(i) {
  unfill(i); const auto = (f, v) => { if (v && !i[f] && !i.edited[f]) { i[f] = v; i.auto[f] = true; } }, sig = (i.src || []).map(e => e.sig || '').join(' ');
  auto('form', formOf(i, formsAt(i.name, i.strength))); if (!i.edited.dose && i.dose) i.dose = unitBy(i.dose, i.form); auto('route', routeOf({ ...i, sig }));
  if (!i.dose && / and |, /.test(i.frequency)) i.split = true; else delete i.split;
  if ((i.src || []).some(e => e.list && !e.unread) && !notDaily(i)) auto('frequency', 'daily'); return i;
}
export const need = i => ['form', 'dose', 'frequency', 'route'].filter(f => !i[f] && !(f === 'dose' && i.split)); // 必填的四项
export const weeklyish = i => notDaily(i);
// 官方药名库里这个规格是什么剂型：t 片，c 胶囊，其他或不止一种返回空
let FM = {}; export function setExtra(r) { FM = r?.f || {}; setRoutes(r?.r); }
function formsAt(name, strength) { const n = nk(name), b = OFFI.has(n) ? n : bare(n); const v = strengthsOf(n), f = String(FM[n] ?? FM[b] ?? '').split('|'); if (!strength || !v.length) return ''; const j = v.findIndex(x => k(x) === k(strength) || mg(x) === mg(strength)); return j >= 0 && /^[tc]$/.test(f[j] || '') ? f[j] : ''; }

// ---- 拍重了的药 ----
// 同一条药的照片隔开了（中间拍过别的药，或点过“下一瓶”）：说明后来又拍到一次。返回后来那几张的编号
export function again(i, seg = {}) { const p = [...i.photos].sort((a, b) => a - b), o = []; let cut = false; for (let n = 1; n < p.length; n++) { if (p[n] - p[n - 1] > 1 || (seg[p[n]] || '') !== (seg[p[n - 1]] || '') && seg[p[n]] && seg[p[n - 1]]) cut = true; if (cut) o.push(p[n]); } return o; }
// 药名相同（含商品名和通用名）或只差一个字母，但有内容不同，没有自动合并的：交给人判断。返回 [前一条, 后一条, 不同的字段]
export function suspects(items, apart = {}) {
  const o = [], near = (a, b) => { const x = squeeze(a), y = squeeze(b); return Math.min(x.length, y.length) > 6 && lev(x, y) === 1 && !ALIKE.some(g => g.some(n => x.includes(squeeze(n))) && g.some(n => y.includes(squeeze(n)))); };
  items.forEach((a, n) => items.slice(n + 1).forEach(b => { if (!a.name || !b.name || apart[[a.id, b.id].sort((x, y) => x - y).join('-')] || a.solo && b.solo) return; const same = sameName(a.name, b.name); if (!same && !(near(a.name, b.name) && !(a.how === 'exact' && b.how === 'exact') && eq(a.strength, b.strength))) return;
    o.push([a, b, [...(same ? [] : ['name']), ...['strength', 'form', 'dose', 'frequency', 'route'].filter(f => a[f] && b[f] && !(a.auto?.[f] || b.auto?.[f]) && (f === 'dose' ? count(a[f]) !== count(b[f]) : k(a[f]) !== k(b[f])))]]); })); return o;
}
