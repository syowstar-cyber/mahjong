// QRコードを作る部品（2026-12-24 Halu雀「確定したら、QRが表示され」）。外の部品も、外のサイトも使わない。heya.js だけが読む。
// 規格（JIS X 0510 / ISO/IEC 18004）の、バイト方式・誤り訂正 M（約15%まで欠けても読める）・型番 1〜10（213バイトまで）だけを作る。記録の URL は約100バイトで、型番 6。
// QR.make(文字) は黒なら true の2次元配列。QR.svg(文字) は、まわりの余白（4つ分）を入れた <svg>。黒と白だけで描く（会のデザインの色を使うと、読めない端末があるため）。
// 直したら kai/tools/qr_check.py で、別に書いた読み取りの手順で元の文字に戻るかを確かめる
window.QR = (() => {
  // 型番ごとの、全部の語数・1かたまりの誤り訂正の語数・かたまりの数（どれも誤り訂正 M）・位置合わせの模様の場所
  const ALL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346], ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLK = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  // 誤り訂正の計算に使う、256通りの数の掛け算（x^8+x^4+x^3+x^2+1 で割った余り）
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x > 127 ? 0x11d : 0); }
  const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
  // data の後ろに付ける、n 語の誤り訂正
  function rs(data, n) {
    let g = [1];
    for (let i = 0; i < n; i++) g = g.concat(0).map((v, j) => v ^ (j ? mul(g[j - 1], EXP[i]) : 0));
    const r = data.concat(Array(n).fill(0));
    data.forEach((_, i) => { const q = r[i]; if (q) g.forEach((v, j) => { r[i + j] ^= mul(v, q); }); });
    return r.slice(data.length);
  }
  // 文字 → 並べる語（かたまりに分けて誤り訂正を付け、互い違いに並べたもの）
  function words(text) {
    const b = [...new TextEncoder().encode(text)], v = ALL.findIndex((a, i) => (i < 9 ? 12 : 20) + b.length * 8 <= (a - ECC[i] * BLK[i]) * 8) + 1;
    if (!v) throw new Error('QR: 長すぎます');
    const cap = ALL[v - 1] - ECC[v - 1] * BLK[v - 1], bits = [];
    const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); };
    put(4, 4); put(b.length, v < 10 ? 8 : 16); b.forEach(x => put(x, 8));
    put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const d = []; for (let i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let i = 0; d.length < cap; i++) d.push(i % 2 ? 0x11 : 0xec);
    const n = BLK[v - 1], short = Math.floor(cap / n), more = cap % n, ds = [], out = [];
    for (let i = 0, p = 0; i < n; i++) { const len = short + (i >= n - more ? 1 : 0); ds.push(d.slice(p, p + len)); p += len; }
    const es = ds.map(x => rs(x, ECC[v - 1]));
    [ds, es].forEach(g => { for (let i = 0; i < Math.max(...g.map(x => x.length)); i++) g.forEach(x => { if (i < x.length) out.push(x[i]); }); });
    return { v, out };
  }
  const MASK = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2,
    (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
  // 読みにくさの点数（小さいほどよい）: 同じ色の並び・2×2 の同じ色・四隅の印に似た並び・黒の割合
  function bad(m) {
    const n = m.length, T = m[0].map((_, c) => m.map(r => r[c]));
    let s = 0, k = 0;
    [m, T].forEach(g => g.forEach(r => {
      for (let i = 0, j; i < n; i = j) { for (j = i + 1; j < n && r[j] === r[i]; j++); if (j - i >= 5) s += j - i - 2; }
      const t = '0000' + r.map(Number).join('') + '0000';
      for (let i = 0; i + 11 <= t.length; i++) { const w = t.slice(i, i + 11); if (w === '00001011101' || w === '10111010000') s += 40; }
    }));
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (m[r][c]) k++; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) s += 3; }
    return s + Math.floor(Math.abs(k * 20 - n * n * 10) / (n * n)) * 10;
  }
  function make(text) {
    const { v, out } = words(text), n = 17 + v * 4, m = Array.from({ length: n }, () => Array(n).fill(null));
    const set = (r, c, on) => { if (r >= 0 && c >= 0 && r < n && c < n) m[r][c] = !!on; };
    // 四隅のうち3つの印（まわりの白も）・目盛りの列・位置合わせの模様
    [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([y, x]) => { for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const q = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(y + r, x + c, q !== 2 && q !== 4); } });
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const A = ALIGN[v - 1], Z = A[A.length - 1];
    A.forEach(y => A.forEach(x => { if ((y === 6 && (x === 6 || x === Z)) || (y === Z && x === 6)) return; for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) set(y + r, x + c, Math.max(Math.abs(r), Math.abs(c)) !== 1); }));
    // 型番の情報（7から上）
    if (v > 6) { let e = v; for (let i = 0; i < 12; i++) e = e << 1 ^ (e >> 11) * 0x1f25; const b = v << 12 | e; for (let i = 0; i < 18; i++) { const r = Math.floor(i / 3), c = n - 11 + i % 3; set(r, c, b >> i & 1); set(c, r, b >> i & 1); } }
    // 形式の情報（誤り訂正 M と、色の入れ替え方 k）。k が null の間は、場所だけ取る
    const form = k => {
      let e = k || 0; for (let i = 0; i < 10; i++) e = e << 1 ^ (e >> 9) * 0x537;
      const b = ((k || 0) << 10 | e) ^ 0x5412, on = i => b >> i & 1;
      for (let i = 0; i < 6; i++) set(i, 8, on(i));
      set(7, 8, on(6)); set(8, 8, on(7)); set(8, 7, on(8));
      for (let i = 9; i < 15; i++) set(8, 14 - i, on(i));
      for (let i = 0; i < 8; i++) set(8, n - 1 - i, on(i));
      for (let i = 8; i < 15; i++) set(n - 15 + i, 8, on(i));
      set(n - 8, 8, true);
    };
    form(null);
    // 語を、右下から2列ずつ、上下に折り返しながら置く（目盛りの列は飛ばす）
    const free = m.map(r => r.map(x => x === null)), len = out.length * 8;
    let i = 0;
    for (let x = n - 1; x > 0; x -= 2) {
      if (x === 6) x--;
      for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const c = x - j, r = (x + 1 & 2) === 0 ? n - 1 - k : k; if (free[r][c]) { m[r][c] = i < len && !!(out[i >> 3] >> 7 - (i & 7) & 1); i++; } }
    }
    // 色の入れ替え方を8通り試して、いちばん読みやすいものにする
    const flip = k => m.forEach((row, r) => row.forEach((_, c) => { if (free[r][c] && !MASK[k](r, c)) row[c] = !row[c]; }));
    const sc = MASK.map((_, k) => { flip(k); form(k); const s = bad(m); flip(k); return s; }), best = sc.indexOf(Math.min(...sc));
    flip(best); form(best);
    return m;
  }
  function svg(text, label) {
    const m = make(text), n = m.length + 8;
    let d = '';
    m.forEach((r, y) => { for (let x = 0, j; x < r.length; x = j) { for (j = x + 1; j < r.length && r[j] === r[x]; j++); if (r[x]) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h' + (j - x) + 'v1h-' + (j - x) + 'z'; } });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" role="img" aria-label="' + (label || 'QRコード') + '" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h' + n + 'v' + n + 'H0z"/><path fill="#000" d="' + d + '"/></svg>';
  }
  return { make, svg, rs };
})();
