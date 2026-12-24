// 普段の回のページの読み込みの手伝い（ホーム画面のアプリ用）。ページの見た目（HTML・アイコン・manifest）だけを手元に置く。
// 設定と組み合わせ（.json）、受け口（script.google.com）は手元に置かず、いつも新しく読む（古い点数を出さない）
const CACHE = 'kai-v2';
// ページ（HTML）は、?g= や ?k= が違っても同じ物なので、? から後ろを取った名前で1つだけ置く（いちばん後に読んだ版だけが残る。URL ごとに置くと、前の版が出ることがある）。
// 部品は URL のまま置く。切れていて、その番号（settei.js?v=4 など）の写しがなければ、いちばん後に置いた番号の物を使う
const keyOf = (rq, u) => /(\/|\.html)$/.test(u.pathname) ? u.origin + u.pathname : rq;
const back = (rq, u) => caches.open(CACHE).then(c => c.match(keyOf(rq, u)).then(r => r || c.matchAll(rq, { ignoreSearch: true }).then(a => a[a.length - 1] || Response.error())));

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('.json') && !u.pathname.endsWith('/manifest.json')) return;
  // まず新しく取りに行き、取れなければ手元の写し（電波が弱いときでもページだけは開ける）
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(keyOf(e.request, u), c)); }
      return r;
    }).catch(() => back(e.request, u))
  );
});
