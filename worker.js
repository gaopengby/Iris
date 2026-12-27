// 后台识别：不占用界面，照片只在本机内存里处理
import * as ort from './ort.mjs';
import { createOcr } from './ocr-core.js';
let ocr;
const FILES = [['det', 'det.onnx', 4745517], ['rec', 'rec6.onnx', 21159378], ['wasm', 'ort.wasm', 0], ['keys', 'keys6.txt', 93655]];
// 每个文件最多试 4 次；30 秒没有动静就断开重来
async function one(u, onBytes) {
  for (let t = 1; ; t++) {
    const c = new AbortController(); let timer = 0; const alive = () => { clearTimeout(timer); timer = setTimeout(() => c.abort(), 30000); };
    try { alive(); const r = await fetch(new URL(u, import.meta.url), { signal: c.signal }); if (!r.ok) throw Error('网站回应 ' + r.status); if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); clearTimeout(timer); onBytes(b.length); return b; }
      const rd = r.body.getReader(), P = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); P.push(value); n += value.length; onBytes(n); } clearTimeout(timer); const b = new Uint8Array(n); let o = 0; for (const p of P) { b.set(p, o); o += p.length; } return b;
    } catch (e) { clearTimeout(timer); onBytes(0); if (t >= 4) throw Error(`文件 ${u} 下载不了（${e.name === 'AbortError' ? '网络没有反应' : e.message}）`); await new Promise(r => setTimeout(r, t * 1000)); }
  }
}
export async function load(post) {
  const got = {}, out = {}; let on = true; const say = () => on && post({ type: 'load', got: Object.values(got).reduce((a, b) => a + b, 0), total: 40.9e6 });
  try { await Promise.all(FILES.map(async ([k, u]) => { out[k] = await one(u, n => { got[k] = n; say(); }); })); } finally { on = false; }
  post({ type: 'start' }); ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = out.wasm.buffer; ocr = await createOcr(ort, { det: out.det, rec: out.rec, keys: new TextDecoder().decode(out.keys) }, { first: 960, recNorm: true }); post({ type: 'ready' });
}
export async function read(d, post) { const t = performance.now(); try { const r = await ocr({ data: new Uint8ClampedArray(d.buf), width: d.w, height: d.h }, p => post({ type: 'step', id: d.id, p })); post({ type: 'done', id: d.id, ms: Math.round(performance.now() - t), ...r }); } catch (e) { post({ type: 'fail', id: d.id, msg: String(e && e.message || e) }); } }
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { const post = m => self.postMessage(m); load(post).catch(e => post({ type: 'dead', msg: String(e && e.message || e) })); self.onmessage = e => read(e.data, post); }
