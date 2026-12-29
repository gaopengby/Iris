// 纸质签字页：把拍的照片整理成一页黑白的 Letter PDF。手机和电脑共用，全部在本机完成
export const W = 612, H = 792;
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
// 找出照片里那张纸的四个角：纸比桌面亮，连成一大片，四边是直的。拿不准就返回 null，整张都留着
export function findPaper(g, w, h) {
  const S = Math.max(1, Math.round(Math.max(w, h) / 320)), sw = Math.floor(w / S), sh = Math.floor(h / S), m = new Uint8Array(sw * sh), H = new Uint32Array(256); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let v = 0; for (const [dx, dy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) v = Math.max(v, g[((y + dy) * S | 0) * w + ((x + dx) * S | 0)]); H[m[y * sw + x] = v]++; }
  let sum = 0, n = sw * sh, wB = 0, sB = 0, best = 0, T = 0; for (let i = 0; i < 256; i++) sum += i * H[i]; for (let i = 0; i < 256; i++) { wB += H[i]; if (!wB || wB === n) continue; sB += i * H[i]; const d = sB / wB - (sum - sB) / (n - wB), v = wB * (n - wB) * d * d; if (v > best) { best = v; T = i; } }
  const seen = new Uint8Array(n); let P = null; for (let i = 0; i < n; i++) { if (seen[i] || m[i] <= T) continue; const q = [i]; seen[i] = 1; for (let a = 0; a < q.length; a++) { const k = q[a], x = k % sw; for (const [j, ok] of [[k - 1, x > 0], [k + 1, x < sw - 1], [k - sw, k >= sw], [k + sw, k + sw < n]]) if (ok && !seen[j] && m[j] > T) { seen[j] = 1; q.push(j); } } if (!P || q.length > P.length) P = q; }
  if (!P || P.length < n * .3) return null; let c = [[1e9], [-1e9], [-1e9], [1e9]]; for (const k of P) { const x = k % sw, y = k / sw | 0, a = x + y, b = x - y; if (a < c[0][0]) c[0] = [a, x, y]; if (b > c[1][0]) c[1] = [b, x, y]; if (a > c[2][0]) c[2] = [a, x, y]; if (b < c[3][0]) c[3] = [b, x, y]; } c = c.map(([, x, y]) => [x + .5, y + .5]);
  const area = Math.abs(c.reduce((t, [x, y], i) => t + x * c[(i + 1) % 4][1] - y * c[(i + 1) % 4][0], 0)) / 2; if (area < n * .3 || area > n * .97) return null;
  // 四边都要是真的纸边：里面亮、外面明显暗。只是阴影分界或纸没拍全的，不裁
  const cx = c.reduce((t, q) => t + q[0], 0) / 4, cy = c.reduce((t, q) => t + q[1], 0) / 4, at = (x, y) => x < 0 || y < 0 || x >= sw || y >= sh ? -1 : m[(y | 0) * sw + (x | 0)]; for (let i = 0; i < 4; i++) { const [ax, ay] = c[i], [bx, by] = c[(i + 1) % 4], L = Math.hypot(bx - ax, by - ay); let nx = (by - ay) / L, ny = (ax - bx) / L, ok = 0; if ((cx - ax) * nx + (cy - ay) * ny > 0) { nx = -nx; ny = -ny; } if (L < Math.min(sw, sh) * .35) return null; for (let k = 1; k < 20; k++) { const x = ax + (bx - ax) * k / 20, y = ay + (by - ay) * k / 20, o = at(x + nx * 4, y + ny * 4), z = at(x - nx * 4, y - ny * 4); if (o < 0 || o < z * .8) ok++; } if (ok < 16) return null; }
  // 裁掉的部分如果还有字或表格线（多半是纸的另一半在阴影里），也不裁
  const far = (x, y) => { let r = -1e9; for (let i = 0; i < 4; i++) { const [ax, ay] = c[i], [bx, by] = c[(i + 1) % 4], L = Math.hypot(bx - ax, by - ay); let v = ((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / L; if ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax) > 0) v = -v; r = Math.max(r, v); } return r; };
  let out = 0, ink = 0; for (let y = 3; y < sh - 3; y++) for (let x = 3; x < sw - 3; x++) { if (far(x + .5, y + .5) < 5) continue; out++; const v = g[(y * S) * w + x * S], M = Math.max(m[y * sw + x - 2], m[y * sw + x + 2], m[(y - 2) * sw + x], m[(y + 2) * sw + x]); if (M > 50 && v < M * .55) ink++; } if (ink > 25 && ink > out * .002) return null;
  return c.map(([x, y]) => [x * S, y * S]);
}
// 按四个角把纸拉正
function flatten(g, w, h, c) {
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), W1 = Math.round(Math.max(D(c[0], c[1]), D(c[3], c[2]))), H1 = Math.round(Math.max(D(c[0], c[3]), D(c[1], c[2]))), [a, b, d, e] = c, sx = a[0] - b[0] + d[0] - e[0], sy = a[1] - b[1] + d[1] - e[1], x1 = b[0] - d[0], x2 = e[0] - d[0], y1 = b[1] - d[1], y2 = e[1] - d[1], z = x1 * y2 - x2 * y1, G = (sx * y2 - x2 * sy) / z, Q = (x1 * sy - sx * y1) / z, A = b[0] - a[0] + G * b[0], B = e[0] - a[0] + Q * e[0], E = b[1] - a[1] + G * b[1], F = e[1] - a[1] + Q * e[1], o = new Uint8Array(W1 * H1);
  for (let y = 0; y < H1; y++) for (let x = 0; x < W1; x++) { const u = .006 + .988 * x / W1, v = .006 + .988 * y / H1, k = G * u + Q * v + 1, X = Math.max(0, Math.min(w - 1.01, (A * u + B * v + a[0]) / k)), Y = Math.max(0, Math.min(h - 1.01, (E * u + F * v + a[1]) / k)), i = X | 0, j = Y | 0, p = X - i, q = Y - j, t = j * w + i; o[y * W1 + x] = (g[t] * (1 - p) + g[t + 1] * p) * (1 - q) + (g[t + w] * (1 - p) + g[t + w + 1] * p) * q; }
  return { g: o, w: W1, h: H1 };
}
// 照片转成一页：转成灰度、去掉阴影让纸变白、居中放进 Letter。rot 是顺时针转几个 90°
export async function photoPage(file, rot = 0, crop = true) {
  let b; try { b = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw Error('这张照片打不开。请用 JPG、PNG 或 PDF；苹果的 HEIC 照片请先存成 JPG'); }
  const k = Math.min(1, 2300 / Math.max(b.width, b.height)); let c = cvs(b.width * k, b.height * k), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0, c.width, c.height); b.close?.();
  let d = x.getImageData(0, 0, c.width, c.height), p = d.data, n = c.width * c.height, g = new Uint8Array(n); for (let i = 0; i < n; i++) g[i] = (p[i * 4] * 77 + p[i * 4 + 1] * 150 + p[i * 4 + 2] * 29) >> 8;
  const q4 = crop && findPaper(g, c.width, c.height); if (q4) { const r = flatten(g, c.width, c.height, q4); g = r.g; c = cvs(r.w, r.h); x = c.getContext('2d', { willReadFrequently: true }); d = x.createImageData(c.width, c.height); p = d.data; n = c.width * c.height; }
  // 每一小块的纸面亮度（取较亮的那部分），放大平滑后当作底色
  const B = Math.max(24, Math.round(Math.max(c.width, c.height) / 36)), bw = Math.ceil(c.width / B), bh = Math.ceil(c.height / B), s = cvs(bw, bh), sx = s.getContext('2d'), sd = sx.createImageData(bw, bh);
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const hs = new Uint32Array(256); let m = 0; for (let y = j * B; y < Math.min(c.height, (j + 1) * B); y += 2) for (let q = i * B; q < Math.min(c.width, (i + 1) * B); q += 2) { hs[g[y * c.width + q]]++; m++; } let a = 0, v = 255; while (v > 0 && (a += hs[v]) < m * .15) v--; const o = (j * bw + i) * 4; sd.data[o] = sd.data[o + 1] = sd.data[o + 2] = Math.max(60, v); sd.data[o + 3] = 255; }
  sx.putImageData(sd, 0, 0); const u = cvs(c.width, c.height), ux = u.getContext('2d', { willReadFrequently: true }); ux.imageSmoothingEnabled = true; ux.imageSmoothingQuality = 'high'; ux.drawImage(s, 0, 0, c.width, c.height); const bg = ux.getImageData(0, 0, c.width, c.height).data;
  for (let i = 0; i < n; i++) { const r = g[i] / bg[i * 4], v = r > .88 ? 255 : r < .35 ? r * 60 : Math.round(21 + (r - .35) / .53 * 234); p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; p[i * 4 + 3] = 255; } x.putImageData(d, 0, 0);
  const o = cvs(W * 200 / 72, H * 200 / 72), y = o.getContext('2d'), t = rot % 2, f = Math.min(o.width / (t ? c.height : c.width), o.height / (t ? c.width : c.height)); y.fillStyle = '#fff'; y.fillRect(0, 0, o.width, o.height); y.imageSmoothingQuality = 'high'; y.translate(o.width / 2, o.height / 2); y.rotate(rot * Math.PI / 2); y.drawImage(c, -c.width * f / 2, -c.height * f / 2, c.width * f, c.height * f); o.cropped = !!q4; return o;
}
// 一页 Letter 的 PDF，里面是一张画好的页面
export async function pagePdf(cv, q = .88) {
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)), w = cv.width, h = cv.height; if (!blob) throw Error('没有生成 PDF，请再试一次'); const j = new Uint8Array(await blob.arrayBuffer()), P = [], at = [], enc = new TextEncoder(); let n = 0; const add = s => { const b = typeof s === 'string' ? enc.encode(s) : s; P.push(b); n += b.length; }, obj = (i, s) => { at[i] = n; add(`${i} 0 obj\n${s}\nendobj\n`); };
  add('%PDF-1.4\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10])); obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>'); obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>`); const c = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`; obj(4, `<</Length ${c.length}>>\nstream\n${c}\nendstream`);
  at[5] = n; add(`5 0 obj\n<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>\nstream\n`); add(j); add('\nendstream\nendobj\n'); obj(6, '<</Title(RN Visit Authentication)/Producer(Iris)>>'); const x = n; add(`xref\n0 7\n0000000000 65535 f \n${[1, 2, 3, 4, 5, 6].map(i => String(at[i]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 7/Root 1 0 R/Info 6 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(P, { type: 'application/pdf' });
}
export const isPdf = async f => f.size > 1000 && await f.slice(0, 5).text() === '%PDF-';
