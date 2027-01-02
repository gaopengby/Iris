// “4 签字”这一页：核对预填内容 → 交给病人签 → 交还护士签 → 生成 PDF。画表格和手写板在 sign.js
import { render, toPdf, prefill, missing, openPad, spots, AG, TYPES, SPOT, W, H, us } from './sign.js';
import { photoPage, pagePdf, isPdf } from './paper.js';
const SGK = {}; // 每位病人的笔迹和 PDF，存在本机数据库 “病人/sg”
const NAME = { p: '病人签名 Patient signature', pd: '病人写日期 Date (patient)', r: '护士签名 RN signature', rd: '护士写日期 Date (RN)' };
export function signUI(c) { // c：{ box, lay, esc, get, put, idb, cur, S, person, today, begin, save, say, sha, out }
  const key = n => n + '/sg', load = async n => SGK[n] ||= { sig: {}, pdf: null, ...(await c.idb.run('readonly', o => o.get(key(n))) || {}) }, hold = n => c.idb.run('readwrite', o => o.put({ sig: SGK[n].sig, pdf: SGK[n].pdf, pv: SGK[n].pv || null }, key(n)));
  const st = () => c.S().sign || {}, now = () => { const p = c.person() || {}, f = prefill(p, c.date(), c.rn()); f.type = c.kind() === 'initial' ? 'initial' : 're'; return Object.assign(f, st().e || {}, { date: c.date() }); }, fields = () => st().got?.length ? st().f : now();
  let who = '', last = '', sure = 0, warned = 0, tmp = null; // tmp：刚选好、还没确定用的纸质签字页
  const twice = (b, t) => { if (Date.now() - sure < 6000 && b.dataset.s) { sure = 0; return true; } sure = Date.now(); const o = b.textContent; b.dataset.s = 1; b.textContent = t; setTimeout(() => { if (b.isConnected) { b.textContent = o; delete b.dataset.s; } }, 6000); return false; };
  async function draw(force) {
    const n = c.cur(); if (!n) return; if (tmp && tmp.n !== n) tmp = null; if (tmp) return force ? paper() : undefined; const s = st(), f = fields(), k = JSON.stringify([n, f, s.got, s.at]); if (!force && k === last) return; if (!force && n === who && c.box.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return; last = k; who = n;
    const got = s.got || [], miss = missing(f), e = c.esc, I = (id, l, o = '') => `<label class="${o}">${l}<input id="g-${id}" autocomplete="off" autocorrect="off" spellcheck="false" value="${e(f[id])}" class="${id !== 'rep' && !String(f[id]).trim() ? 'lack' : ''}"></label>`, seg = (id, a, v) => `<div class="sg-seg" role="group">${a.map(([x, t]) => `<button type="button" data-g="${id}" data-v="${x}" aria-pressed="${x === v}">${t}</button>`).join('')}</div>`; let h = '';
    if (s.paper) h += `<p class="sg-ok">✓ 用的是纸质签字页（${e(when(s.at))} 放入）。上传时会一起传到电脑。</p>`; else if (s.at) h += `<p class="sg-ok">✓ 已签好 ${e(when(s.at))}。上传时会一起传到电脑。</p>`; else if (got.length) h += `<p class="sg-w">${['p', 'pd'].every(x => got.includes(x)) ? '病人已签，护士还没签完。' : '还没有签完。'}点“继续签”接着签。</p>`;
    if (got.length && !s.paper && c.S().date && c.S().date !== f.date) h += `<p class="sg-w">访视日期后来改过，签字页上还是 ${e(us(f.date))}。要改的话请点“修改内容”再重新签。</p>`;
    if (!got.length) {
      h += `<div class="hd"><h2>核对内容</h2></div><p class="mut">已按病人资料填好，可以直接改。签名和日期由病人和护士手写。</p>${miss.length ? `<p class="sg-w">还空着：${e(miss.join('、'))}</p>` : ''}`;
      h += `<p class="sg-l">公司表格</p>${seg('ag', Object.keys(AG).map(x => [x, x]), f.ag)}<p class="sg-l">访视类型 Visit Type${f.ag && f.ag !== 'ABI' ? `<span class="mut">　${f.ag} 的表上没有这一栏</span>` : ''}</p>${seg('type', TYPES.map(([a, , z]) => [a, z]), f.type)}`;
      h += `<div class="f">${I('rn', '护士姓名 Name of RN')}${I('name', '病人姓名 Name')}${I('ins', '保险号 Insurance / Member ID')}${I('aid', 'Agency ID')}${I('phone', '联系电话')}<span></span>${I('addr', '家庭地址', 'full')}</div><p class="sg-l">访视地点</p>${seg('same', [['1', '病人家里'], ['', '别的地址']], f.same ? '1' : '')}<div class="f">${f.same ? '' : I('place', '这次访视的地址', 'full')}${I('rep', '如果由家属代签：代签人姓名和关系（病人自己签请留空）', 'full')}</div>`;
    }
    h += `<div class="hd"><h2>${got.length ? '签字页' : '预览'}</h2></div><div class="sg-prev"><canvas></canvas></div><div class="act" style="padding:12px 0">${s.at ? '<button type="button" class="main" data-do="out">存成 PDF</button>' : `<button type="button" class="main" data-do="go">${got.length ? '继续签' : '交给病人签'}</button>`}${got.length ? `<button type="button" data-do="redo">${s.paper ? '不用这份纸质的' : '修改内容（要重新签）'}</button>` : ''}<label class="sg-file">${s.paper ? '换一份纸质的' : '已在纸上签了：拍照或选文件'}<input type="file" id="g-paper" accept="image/*,application/pdf"></label></div><p class="mut" id="g-msg" role="status"></p>`;
    c.box.innerHTML = h; const sg = await load(n); if (n !== c.cur()) return; const cv = c.box.querySelector('canvas'); if (s.paper) { if (sg.pv) { const m = await createImageBitmap(sg.pv); cv.width = m.width; cv.height = m.height; cv.getContext('2d').drawImage(m, 0, 0); } else c.box.querySelector('.sg-prev').innerHTML = '<p style="padding:16px;color:#111">放入的是 PDF 文件，点“存成 PDF”可以打开看。</p>'; } else if (cv) await render(f, got.length ? sg.sig : {}, Math.min(3, Math.max(1.4, cv.clientWidth * devicePixelRatio / W || 2)), cv).catch(() => {});
  }
  const when = t => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), tell = t => { const m = c.box.querySelector('#g-msg'); if (m) m.textContent = t; };
  const edit = (k, v) => { if (st().got?.length) return; const S = c.S(); S.sign ||= {}; (S.sign.e ||= {})[k] = v; c.save(); };
  c.box.addEventListener('input', e => { if (e.target.id === 'g-paper') return; const k = e.target.id?.slice(2); if (e.target.id?.startsWith('g-')) { edit(k, e.target.value); if (k !== 'rep') e.target.classList.toggle('lack', !e.target.value.trim()); } });
  c.box.addEventListener('change', e => { if (e.target.id === 'g-paper') { const f = e.target.files[0]; if (f) pick(f); return; } if (e.target.id?.startsWith('g-')) setTimeout(() => draw(), 0); });
  c.box.addEventListener('click', async e => {
    const g = e.target.closest('[data-g]'); if (g) { edit(g.dataset.g, g.dataset.g === 'same' ? !!g.dataset.v : g.dataset.v); return draw(true); }
    const b = e.target.closest('[data-do]'); if (!b) return; const n = c.cur(), s = st();
    if (b.dataset.do === 'drop') { tmp = null; return draw(true); } if (b.dataset.do === 'use') return use(b); if (b.dataset.do === 'turn' || b.dataset.do === 'crop') { b.disabled = true; const t = tmp; if (b.dataset.do === 'crop') t.raw = !t.raw; else t.rot = (t.rot + 1) % 4; t.page = await photoPage(t.file, t.rot, !t.raw); if (tmp === t) paper(); return; }
    if (b.dataset.do === 'out') { const sg = await load(n); if (!sg.pdf) return tell('这台设备上没有找到 PDF，请重新签一次。'); return c.out(sg.pdf, `${s.f.aid.replace(/[^A-Za-z0-9-]/g, '')}_${s.f.date}_signature.pdf`).then(t => tell(t), x => tell(x.message)); }
    if (b.dataset.do === 'redo') { if (!twice(b, s.paper ? '确定不用？再点一次' : '两人都要重新签。确定就再点一次')) return; await load(n); SGK[n] = { sig: {}, pdf: null }; await hold(n); const S = c.S(); S.sign = { e: { ...S.sign.f, date: undefined } }; delete S.sign.e.date; c.save(); return draw(true); }
    if (b.dataset.do === 'go') { const f = fields(); if (!f.ag) return tell('请先选是哪家公司的表格。'); const m = missing(f); if (!st().got?.length && m.length && Date.now() - warned > 8000) { warned = Date.now(); return tell(`还空着：${m.join('、')}。可以先补上；要空着签，请再点一次。`); } warned = 0; await kiosk(n); }
  });
  // 纸质签字页：先看清楚，再决定用不用。日期跟着这次访视，不另开新的一次
  function paper() {
    const t = tmp; c.box.innerHTML = `<div class="hd"><h2>纸质签字页</h2></div><p class="mut">请核对是不是这位病人的，签名和日期看不看得清。会存到 ${us(c.S().date || c.today())} 的访视。</p>${st().got?.length ? '<p class="sg-w">会替换这台设备上现在的签字。</p>' : ''}<div class="sg-prev">${t.pdf ? `<p style="padding:16px;color:#111">PDF 文件：${c.esc(t.file.name)}</p>` : ''}</div><div class="act" style="padding:12px 0"><button type="button" class="main" data-do="use">用这份</button>${t.pdf ? '' : '<button type="button" data-do="turn">转 90°</button>' + (t.page.cropped || t.raw ? `<button type="button" data-do="crop">${t.raw ? '裁掉纸外面' : '不裁边'}</button>` : '')}<button type="button" data-do="drop">取消</button></div><p class="mut" id="g-msg" role="status"></p>`; if (t.page) c.box.querySelector('.sg-prev').append(t.page);
  }
  async function pick(file) { const n = c.cur(); tell('正在整理…'); try { const pdf = await isPdf(file); if (pdf && file.size > 1e7) throw Error('这个 PDF 超过 10 MB，请用小一点的'); const page = pdf ? null : await photoPage(file, 0); if (n !== c.cur()) return; tmp = { n, file, pdf, page, rot: 0 }; paper(); } catch (e) { tell(e.message || '这个文件打不开'); } }
  async function use(b) {
    const t = tmp; b.disabled = true; try { const pdf = t.pdf ? new Blob([await t.file.arrayBuffer()], { type: 'application/pdf' }) : await pagePdf(t.page), pv = t.page ? await new Promise(r => t.page.toBlob(r, 'image/jpeg', .7)) : null, sha = await c.sha(pdf), f = fields(); if (t.n !== c.cur()) return; c.begin(true); const S = c.S(); f.date = S.date; S.sign = { e: S.sign?.e, f, got: ['paper'], paper: true, at: new Date().toISOString(), sha }; SGK[t.n] = { sig: {}, pdf, pv }; tmp = null; await hold(t.n); c.save(); await draw(true); c.redraw(); } catch (e) { b.disabled = false; tell(e.message || '没有存成，请再试一次'); }
  }
  // 全屏签字：只看得到这张表，看不到其他病人和内容
  async function kiosk(n) {
    if (!st().got?.length) { const f = now(); c.begin(); const S = c.S(); f.date = S.date || f.date; S.sign = { e: S.sign?.e, f, got: [], at: '' }; } const S = c.S(), s = S.sign, f = s.f, sg = await load(n), L = c.lay, has = k => s.got.includes(k); let ph = has('p') && has('pd') ? 'mid' : 'pt', busy = false; const px = Math.min(3.2, Math.max(2, Math.min(innerWidth, 900) * devicePixelRatio / W));
    L.hidden = false; document.body.style.overflow = 'hidden'; const close = () => { L.hidden = true; L.innerHTML = ''; document.body.style.overflow = ''; L.onclick = null; draw(true); c.redraw(); };
    async function page() {
      if (ph === 'mid') { L.innerHTML = `<div class="sg-mid"><p>请把设备交还给护士</p><p>Please return the device to the nurse</p><button type="button" class="main" data-q="rn">我是护士，继续</button></div>`; return; }
      const on = ph === 'pt' ? ['p', 'pd'] : ['r', 'rd'], done = on.every(has), sp = spots(f.ag);
      if (!L.querySelector('.sg-pg')) L.innerHTML = `<div class="sg-top"><b></b><button type="button" data-q="x">退出</button></div><div class="sg-body"><div class="sg-pg"><canvas aria-label="RN Visit Authentication"></canvas><div class="sg-hot"></div></div></div><div class="sg-bot"><button type="button" class="main" data-q="next"></button></div><div class="sg-lay"></div>`;
      L.querySelector('.sg-top b').textContent = ph === 'pt' ? '请核对内容，然后在标出的地方签名、写日期　Please review, sign and date' : '护士：签名，写日期'; const nx = L.querySelector('[data-q=next]'); nx.textContent = ph === 'pt' ? '签好了 Done' : '完成'; nx.disabled = !done;
      L.querySelector('.sg-hot').innerHTML = on.map(k => { const [X, Y, w, h] = sp[k]; return `<button type="button" data-spot="${k}" class="${has(k) ? 'ok' : ''}" style="left:${X / W * 100}%;top:${Y / H * 100}%;width:${w / W * 100}%;height:${h / H * 100}%" aria-label="${NAME[k]}">${has(k) ? '' : k.length > 1 ? '点这里写日期 Date' : '点这里签名 Sign here'}</button>`; }).join('');
      await render(f, sg.sig, px, L.querySelector('canvas'));
    }
    await page(); L.querySelector('.sg-hot button')?.scrollIntoView({ block: 'center' });
    L.onclick = async e => { const q = e.target.closest('[data-q]')?.dataset.q, k = e.target.closest('[data-spot]')?.dataset.spot; if (busy) return;
      if (q === 'x') return close(); if (q === 'rn') { ph = 'rn'; L.innerHTML = ''; await page(); L.querySelector('.sg-hot button')?.scrollIntoView({ block: 'center' }); return; }
      if (k) { const y = L.querySelector('.sg-lay'); return openPad(y, NAME[k] + (k === 'p' && f.rep ? `：${c.esc(f.rep)}` : ''), async v => { if (!v) return; sg.sig[k] = v; if (!has(k)) s.got.push(k); await hold(n); c.save(); await page(); }); }
      if (q === 'next') { if (ph === 'pt') { ph = 'mid'; return page(); } busy = true; const b = e.target.closest('button'); b.textContent = '正在生成…'; try { sg.pdf = await toPdf(f, sg.sig); s.sha = await c.sha(sg.pdf); s.at = new Date().toISOString(); await hold(n); c.save(); close(); } catch (x) { busy = false; b.textContent = '没有生成，再点一次'; } }
    };
  }
  return { draw, load, wipe(n) { delete SGK[n]; c.idb.run('readwrite', o => o.delete(key(n))); if (who === n) last = ''; } };
}
// 上传用：签好了才传
export const signMeta = s => s?.at ? { company: s.f.ag, visit_type: s.f.type, visit_date: s.f.date, rn: s.f.rn, rep: s.f.rep || '', same_as_home: !!s.f.same, signed_at: s.at, sha: s.sha, ...(s.paper ? { source: 'paper' } : {}) } : null;
