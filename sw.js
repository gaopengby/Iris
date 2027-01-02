// 把程序文件存在手机里，断网也能打开。换新版时改下面的版本号。
const V = 'iris-29', F = ['./', 'index.html', 'app.js', 'worker.js', 'ocr-core.js', 'parser.js', 'list.js', 'route.js', 'form-data.js', 'form-ui.js', 'dosing.js', 'lexicon.js', 'link.js', 'sign.js', 'sign-ui.js', 'paper.js', 'jsqr.js', 'qrcode.js', 'app.webmanifest', 'icon.png', 'ort.mjs', 'ort.wasm', 'det.onnx', 'rec6.onnx', 'keys6.txt'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('iris-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
