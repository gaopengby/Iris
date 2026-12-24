// 后台识别：不占用界面，照片只在本机内存里处理
import * as ort from './m/ort.mjs';
import { createOcr } from './ocr-core.js';
let ocr;
const FILES = [['det', 'm/det.onnx', 4745517], ['rec', 'm/rec.onnx', 10857958], ['wasm', 'm/ort.wasm', 0], ['keys', 'm/keys.txt', 26250]];
export async function load(post) {
  const got = {}, tot = {}, say = () => post({ type: 'load', got: Object.values(got).reduce((a, b) => a + b, 0), total: 31e6 }), out = {};
  await Promise.all(FILES.map(async ([k, u]) => { const r = await fetch(new URL(u, import.meta.url)); if (!r.ok) throw Error('下载失败：' + u + ' ' + r.status); if (!r.body) { out[k] = new Uint8Array(await r.arrayBuffer()); return; } const rd = r.body.getReader(), P = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; P.push(value); n += value.length; got[k] = n; say(); } const b = new Uint8Array(n); let o = 0; for (const p of P) { b.set(p, o); o += p.length; } out[k] = b; }));
  post({ type: 'start' }); ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = out.wasm.buffer; ocr = await createOcr(ort, { det: out.det, rec: out.rec, keys: new TextDecoder().decode(out.keys) }); post({ type: 'ready' });
}
export async function read(d, post) { const t = performance.now(); try { const r = await ocr({ data: new Uint8ClampedArray(d.buf), width: d.w, height: d.h }, p => post({ type: 'step', id: d.id, p })); post({ type: 'done', id: d.id, ms: Math.round(performance.now() - t), ...r }); } catch (e) { post({ type: 'fail', id: d.id, msg: String(e && e.message || e) }); } }
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { const post = m => self.postMessage(m); load(post).catch(e => post({ type: 'dead', msg: String(e && e.message || e) })); self.onmessage = e => read(e.data, post); }
