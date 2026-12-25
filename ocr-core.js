// 文字识别核心：找出文字行 → 摆正 → 读出文字。纯计算，不联网。
// 图像格式：{data: Uint8ClampedArray RGBA, width, height}
export function resize(im, W, H) {
  const o = new Uint8ClampedArray(W * H * 4), sx = im.width / W, sy = im.height / H, a = Math.max(1, Math.round(sx)), b = Math.max(1, Math.round(sy)), d = im.data, w = im.width, h = im.height;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, bl = 0, n = 0; const x0 = Math.floor(x * sx), y0 = Math.floor(y * sy);
    for (let j = 0; j < b; j++) { const yy = Math.min(h - 1, y0 + j) * w; for (let i = 0; i < a; i++) { const p = (yy + Math.min(w - 1, x0 + i)) * 4; r += d[p]; g += d[p + 1]; bl += d[p + 2]; n++; } }
    const q = (y * W + x) * 4; o[q] = r / n; o[q + 1] = g / n; o[q + 2] = bl / n; o[q + 3] = 255;
  }
  return { data: o, width: W, height: H };
}
export function rotate(im, deg) {
  const { data: d, width: w, height: h } = im, s = deg === 180, W = s ? w : h, H = s ? h : w, o = new Uint32Array(W * H), i32 = new Uint32Array(d.buffer, d.byteOffset, w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = deg === 90 ? x * W + (W - 1 - y) : deg === 270 ? (H - 1 - x) * W + y : (H - 1 - y) * W + (W - 1 - x); o[p] = i32[y * w + x]; }
  return { data: new Uint8ClampedArray(o.buffer), width: W, height: H };
}
function hull(P) {
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), L = [], U = [];
  for (const p of P) { while (L.length > 1 && c(L[L.length - 2], L[L.length - 1], p) <= 0) L.pop(); L.push(p); }
  for (const p of P.slice().reverse()) { while (U.length > 1 && c(U[U.length - 2], U[U.length - 1], p) <= 0) U.pop(); U.push(p); }
  return L.slice(0, -1).concat(U.slice(0, -1));
}
// 最小外接矩形，返回 {cx, cy, w, h, a}，w 为文字方向
function minRect(P) {
  const H = hull(P); let best = null;
  if (H.length < 3) return null;
  for (let i = 0; i < H.length; i++) {
    const p = H[i], q = H[(i + 1) % H.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(a), s = Math.sin(a); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of H) { const u = x * c + y * s, v = -x * s + y * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
    const w = x1 - x0, h = y1 - y0; if (!best || w * h < best.w * best.h) { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; best = { cx: mx * c - my * s, cy: mx * s + my * c, w, h, a }; }
  }
  while (best.a > Math.PI / 4) { best.a -= Math.PI / 2; [best.w, best.h] = [best.h, best.w]; }
  while (best.a <= -Math.PI / 4) { best.a += Math.PI / 2; [best.w, best.h] = [best.h, best.w]; }
  return best;
}
export function findBoxes(prob, W, H, thr = 0.3, minScore = 0.5) {
  const seen = new Uint8Array(W * H), out = [], st = new Int32Array(W * H);
  for (let k = 0; k < W * H; k++) {
    if (seen[k] || prob[k] < thr) continue; let n = 0, sp = 0, sum = 0; const edge = []; st[sp++] = k; seen[k] = 1;
    while (sp) { const p = st[--sp], x = p % W, y = (p / W) | 0; n++; sum += prob[p]; let e = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) { e = true; continue; } const q = Y * W + X; if (prob[q] < thr) e = true; else if (!seen[q]) { seen[q] = 1; st[sp++] = q; } }
      if (e) edge.push([x, y]); }
    if (n < 24 || sum / n < minScore) continue; const r = minRect(edge); if (!r) continue; r.w += 1; r.h += 1; if (Math.min(r.w, r.h) < 3) continue;
    const d = r.w * r.h * 1.7 / (2 * (r.w + r.h)); r.w += 2 * d; r.h += 2 * d; out.push(r);
  }
  return out;
}
function crop(im, r, H) {
  const W = Math.max(16, Math.min(1600, Math.round(r.w / r.h * H))), o = new Float32Array(3 * H * W), c = Math.cos(r.a), s = Math.sin(r.a), d = im.data, w = im.width, h = im.height, N = H * W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = ((x + .5) / W - .5) * r.w, v = ((y + .5) / H - .5) * r.h; let X = r.cx + u * c - v * s, Y = r.cy + u * s + v * c; X = X < 0 ? 0 : X > w - 1.001 ? w - 1.001 : X; Y = Y < 0 ? 0 : Y > h - 1.001 ? h - 1.001 : Y;
    const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, p = (y0 * w + x0) * 4, q = p + w * 4, i = y * W + x;
    for (let k = 0; k < 3; k++) { const z = (d[p + k] * (1 - fx) + d[p + 4 + k] * fx) * (1 - fy) + (d[q + k] * (1 - fx) + d[q + 4 + k] * fx) * fy; o[(2 - k) * N + i] = z / 255; }
  }
  return { o, W, H };
}
// 新旧两代模型的输入处理不同：norm 为 true 时按官方方式归一化
export async function createOcr(ort, files, opt = {}) {
  const so = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false }, det = await ort.InferenceSession.create(files.det, so), rec = await ort.InferenceSession.create(files.rec, so), keys = files.keys.replace(/\r/g, '').split('\n'); if (keys[keys.length - 1] === '') keys.pop(); keys.push(' ');
  const DET = opt.detSize || 1280, dn = opt.detNorm ?? false, rn = opt.recNorm ?? false, ZOOM = opt.zoom ?? true, M = [.485, .456, .406], D = [.229, .224, .225], di = det.inputNames[0], ri = rec.inputNames[0];
  async function detect(im, size = DET, up = 1) {
    const k = Math.min(up, size / Math.max(im.width, im.height)), W = Math.max(32, Math.round(im.width * k / 32) * 32), H = Math.max(32, Math.round(im.height * k / 32) * 32), s = resize(im, W, H), N = W * H, x = new Float32Array(3 * N);
    for (let c = 0; c < 3; c++) { const a = dn ? M[c] : 0, b = dn ? D[c] : 1; for (let i = 0; i < N; i++) x[c * N + i] = (s.data[i * 4 + 2 - c] / 255 - a) / b; }
    const r = await det.run({ [di]: new ort.Tensor('float32', x, [1, 3, H, W]) }), p = r[det.outputNames[0]].data, sx = im.width / W, sy = im.height / H;
    return findBoxes(p, W, H).map(b => ({ cx: b.cx * sx, cy: b.cy * sy, w: b.w * sx, h: b.h * sy, a: b.a }));
  }
  async function read(im, b) {
    const { o, W, H } = crop(im, b, 48); if (rn) for (let i = 0; i < o.length; i++) o[i] = o[i] * 2 - 1; const r = (await rec.run({ [ri]: new ort.Tensor('float32', o, [1, 3, H, W]) }))[rec.outputNames[0]], T = r.dims[1], C = r.dims[2], d = r.data; let t = '', sum = 0, n = 0, last = 0;
    for (let i = 0; i < T; i++) { let m = 0, v = -1; for (let c = 0, q = i * C; c < C; c++) if (d[q + c] > v) { v = d[q + c]; m = c; } if (m && m !== last) { t += keys[m - 1] ?? ''; sum += v; n++; } last = m; }
    return { t: t.trim(), s: n ? sum / n : 0 };
  }
  const flip = b => ({ ...b, a: b.a + Math.PI }), med = a => a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0;
  // 瓶子只占画面一小块时字太小：把有字的几块分别切出来放大，再找一遍
  function regions(B, im) {
    const R = B.map(b => { const c = Math.abs(Math.cos(b.a)), s = Math.abs(Math.sin(b.a)), w = (b.w * c + b.h * s) / 2, h = (b.w * s + b.h * c) / 2, g = b.h * 1.6; return { x0: b.cx - w - g, x1: b.cx + w + g, y0: b.cy - h - g, y1: b.cy + h + g, h: [b.h], n: 1 }; });
    for (let again = true; again;) { again = false; out: for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) { R[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), h: a.h.concat(b.h), n: a.n + b.n }; R.splice(j, 1); again = true; break out; } } }
    return R.filter(r => r.n > 1).sort((a, b) => b.n - a.n).slice(0, 5).map(r => { const x = Math.max(0, Math.floor(r.x0)), y = Math.max(0, Math.floor(r.y0)); return { x, y, w: Math.min(im.width, Math.ceil(r.x1)) - x, h: Math.min(im.height, Math.ceil(r.y1)) - y, th: med(r.h), n: r.n }; });
  }
  const cut = (im, r) => { const o = new Uint8ClampedArray(r.w * r.h * 4); for (let y = 0; y < r.h; y++) { const s = ((r.y + y) * im.width + r.x) * 4; o.set(im.data.subarray(s, s + r.w * 4), y * r.w * 4); } return { data: o, width: r.w, height: r.h }; };
  async function zoomIn(im, B) {
    const k0 = Math.min(1, (opt.first || DET) / Math.max(im.width, im.height)); let out = B; 
    for (const r of regions(B, im)) { const k1 = Math.min(2, DET / Math.max(r.w, r.h)); if (k1 < k0 * 1.25) continue; const N = (await detect(cut(im, r), DET, 2)).map(b => ({ ...b, cx: b.cx + r.x, cy: b.cy + r.y })); if (!N.length) continue; out = out.filter(b => !(b.cx > r.x && b.cx < r.x + r.w && b.cy > r.y && b.cy < r.y + r.h)).concat(N); }
    return out;
  }
  return async function recognize(im, onStep = () => {}) {
    let B = await detect(im, opt.first || DET), turned = 0; onStep(.2);
    // 瓶子横放：多数文字框是竖的，先把照片转正
    const tall = B.filter(b => b.h > b.w * 1.6), wide = B.filter(b => b.w > b.h * 1.6), len = L => L.reduce((s, b) => s + Math.max(b.w, b.h), 0);
    if (len(tall) > len(wide) * 1.2 && tall.length > 1) { im = rotate(im, 90); turned = 90; B = await detect(im, opt.first || DET); }
    // 倒放：用最长的几行比较正反两种读法
    const top = B.slice().sort((a, b) => b.w - a.w).slice(0, 4); let up = 0, dn = 0; for (const b of top) { up += (await read(im, b)).s; dn += (await read(im, flip(b))).s; }
    if (dn > up + .15 * top.length) { im = rotate(im, 180); turned += 180; B = B.map(b => ({ ...b, cx: im.width - b.cx, cy: im.height - b.cy })); }
    if (ZOOM) B = await zoomIn(im, B); onStep(.4);
    B = B.filter(b => b.w > b.h * .6).sort((a, b) => a.cy - b.cy).slice(0, 160); const out = [];
    for (let i = 0; i < B.length; i++) { const r = await read(im, B[i]); if (r.t && r.s > .5) out.push({ ...B[i], ...r }); if (i % 3 === 0) onStep(.4 + .6 * i / B.length); }
    return { lines: out, turned, width: im.width, height: im.height };
  };
}
