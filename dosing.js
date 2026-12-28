// 频次写法统一与每日总量，规则与电脑端 R/dosing.R 一致
const one = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const W = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, twelve: 12 };
export function words(x) {
  let s = one(x).toLowerCase().replace(/[–—]/g, '-'); for (const k in W) s = s.replace(new RegExp('\\b' + k + '\\b', 'g'), W[k]);
  return s.replace(/\bhalf( a| of a)?\b/g, '1/2').replace(/½/g, '1/2').replace(/\bthrice\b/g, '3 times').replace(/\btwice\b/g, '2 times').replace(/\bonce\b/g, '1 times').replace(/\s+/g, ' ').trim();
}
export function canonFreq(x) {
  let s = words(x); if (!s) return ''; const r = (a, b) => { s = s.replace(a, b); };
  r(/[.]$/, ''); r(/\b([a-z])\.(?=[a-z]\b)/g, '$1'); r(/\b(qd|bid|tid|qid|prn|qhs|hs)\./g, '$1');
  r(/(\d) ?x ?(?=daily|day|a day|per day|\/)/g, '$1 times '); r(/\bx ?(\d) ?(daily|a day)/g, '$1 times daily'); r(/ times? ?(a|per|each|every|\/) ?day\b/g, ' times daily'); r(/ time daily/g, ' times daily');
  r(/\/ ?prn|, ?prn|\bprn\b/g, ' as needed'); r(/\bbid\b/g, '2 times daily'); r(/\btid\b/g, '3 times daily'); r(/\bqid\b/g, '4 times daily'); r(/\bqod\b/g, 'every other day'); if (!/\b(eyes?|drops?|gtts?|os|ou|ophth\w*)\b/.test(s)) r(/\bo\.?d\b\.?/g, 'daily'); r(/\b1 times? (?=(every|at|in|q))/g, ''); r(/\b(qwk|qw|1 times weekly|1 times (a|per) week|every week|1 times every week)\b/g, 'weekly');
  r(/\bq ?(\d+)(?: ?- ?(\d+))? ?(h|hr|hrs|hours?)\b/g, (m, a, b) => `every ${a}${b ? '-' + b : ''} hours`); r(/\bevery (\d+)(?: ?(?:-|to) ?(\d+))? ?(hours?|hrs?|h)\b/g, (m, a, b) => `every ${a}${b ? '-' + b : ''} hours`); r(/ ?- ?/g, '-');
  r(/\b(qhs|hs|nightly|every night at bedtime|every bedtime|every night|at night|before bed)\b/g, 'at bedtime'); r(/\bqam\b|\bin the morning\b|\beach morning\b/g, 'every morning'); r(/\bqpm\b|\bin the evening\b|\beach evening\b/g, 'every evening');
  r(/\b(qd|1 times daily|every day|each day|a day|1 times every day)\b/g, 'daily'); r(/\bdaily (at bedtime|every morning|every evening)\b/g, '$1'); return one(s);
}
const UNIT = { tablet: 'tablets?|tabs?|caplets?', capsule: 'capsules?|caps?|softgels?', pill: 'pills?', puff: 'puffs?|inhalations?', drop: 'drops?|gtts?', mL: 'ml|milliliters?', unit: 'units?|iu', patch: 'patch(?:es)?', spray: 'sprays?', packet: 'packets?', scoop: 'scoops?', suppository: 'suppositor(?:y|ies)', mg: 'mg', mcg: 'mcg|ug', g: 'g|gm|gms|grams?' };
export const UNITS = Object.values(UNIT).join('|'); const uname = u => Object.keys(UNIT).find(k => new RegExp(`^(?:${UNIT[k]})$`, 'i').test(u));
export const AMT = '(\\d+ \\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?)';
const num = s => s.trim().split(' ').reduce((t, z) => { const [a, b] = z.split('/').map(Number); return t + (b ? a / b : a); }, 0);
export function amount(x, form = '') {
  const s = one(words(x).replace(/^(take|give|inhale|inject|use|apply|instill) /, '').replace(/\b(by mouth|orally|po)\b/g, '')), m = s.match(new RegExp(`^${AMT}(?: ?(?:-|to|or) ?${AMT})? ?(${UNITS})?$`)); if (!m) return null;
  const u = m[3] ? uname(m[3]) : /caps/i.test(form) ? 'capsule' : /tab/i.test(form) ? 'tablet' : null, lo = num(m[1]), hi = m[2] ? num(m[2]) : lo; return u && lo > 0 && hi >= lo && isFinite(hi) ? { lo, hi, unit: u } : null;
}
const fmt = x => String(+x.toFixed(4)), plural = (n, u) => ['mL', 'mg', 'mcg', 'g'].includes(u) ? u : n === 1 || (n < 1) ? u : u === 'patch' ? 'patches' : u === 'suppository' ? 'suppositories' : u + 's';
export function times(f) {
  let s = canonFreq(f), prn = false; if (/ ?as needed$/.test(s)) { prn = true; s = s.replace(/ ?as needed$/, ''); }
  if (!s) return { kind: 'unknown' }; if (/^((weekly|every other day|every \d+ days)( at bedtime| every morning| every evening)|weekly|every other day|every \d+ days|1 times monthly|monthly)$/.test(s)) return { kind: 'nondaily' }; let m;
  if (/^(daily|at bedtime|every morning|every evening)$/.test(s)) return { kind: 'ok', lo: 1, hi: 1, prn };
  if (/^every morning and (at bedtime|every evening)$/.test(s)) return { kind: 'ok', lo: 2, hi: 2, prn };
  if (m = s.match(/^(\d)(?:-(\d))? times daily$/)) return { kind: 'ok', lo: +m[1], hi: +(m[2] || m[1]), prn };
  if (m = s.match(/^every (\d+)(?:-(\d+))? hours$/)) { const a = +m[1], b = +(m[2] || a); if (!a || a > 24) return { kind: 'unknown' }; return { kind: 'ok', lo: 24 / b, hi: 24 / a, prn, odd: 24 % a > 0 }; }
  return { kind: 'unknown' };
}
export function daily({ strength = '', form = '', dose = '', frequency = '' }) {
  const no = { kind: 'unknown', value: '' }; if (!dose && !frequency) return no; let hi, unit, upto = false, est = false;
  const sp = canonFreq(frequency), re = new RegExp(`^${AMT} ?(${UNITS})? (every morning|every evening|at bedtime|at noon)$`), parts = !dose && / and |, /.test(sp) ? sp.split(/ and |, /).map(p => p.trim().match(re)) : null;
  if (parts && parts.every(Boolean)) { const us = [...new Set(parts.map(p => p[2] ? uname(p[2]) : amount('1', form)?.unit).filter(Boolean))]; if (us.length !== 1) return no; hi = parts.reduce((t, p) => t + num(p[1]), 0); unit = us[0]; est = true; }
  else { const t = times(frequency); if (t.kind !== 'ok') return { kind: t.kind, value: '' }; const a = amount(dose, form); if (!a) return no; hi = a.hi * t.hi; unit = a.unit; upto = t.prn || a.hi > a.lo || t.hi > t.lo; est = upto || !!t.odd; }
  let mass = '', m; const s = one(strength).toLowerCase().replace(/,/g, ''), nice = u => u === 'iu' || /^unit/.test(u) ? 'units' : u;
  if (['tablet', 'capsule', 'pill', 'puff', 'patch', 'spray', 'packet', 'suppository'].includes(unit)) {
    if (m = s.match(/^(\d+(?:\.\d+)?) ?(mg|mcg|g|units?|iu)$/)) mass = fmt(hi * m[1]) + ' ' + nice(m[2]); else if (m = s.match(/^(\d+(?:\.\d+)?) ?(mg|mcg)? ?[-/] ?(\d+(?:\.\d+)?) ?(mg|mcg)$/)) { if (!m[2] || m[2] === m[4]) mass = `${fmt(hi * m[1])}/${fmt(hi * m[3])} ${m[4]}`; }
  } else if (unit === 'mL' && (m = s.match(/^(\d+(?:\.\d+)?) ?(mg|mcg|g|units?) ?\/ ?(\d+(?:\.\d+)?)? ?ml$/))) mass = fmt(hi * m[1] / (m[3] || 1)) + ' ' + nice(m[2]);
  return { kind: est ? 'est' : 'calc', value: `${upto ? 'up to ' : ''}${fmt(hi)} ${plural(hi, unit)}/day${mass ? ` (${mass}/day)` : ''}` };
}
