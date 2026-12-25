// 卓の点数表示を写真から読む（2026-12-24 主催「写真で点数を入れる」。会場の卓＝アモスレックスの手元の表示）。
// 表示は、赤く光る4桁の数字が4つ（左の人・向かいの人・右の人・手前の大きい字がこの席の人）。百点単位（0250＝25,000点）。
// 写真はこの端末の中だけで読み、どこへも送らない。読んだ点数は人が確かめて送信する（このファイルは読むだけで、欄に入れるのは点数入力ページ）。
// 読む順: 1. 暗い所にある赤い光を拾う → 2. かたまりごとに、4つの数字の並び（ひな形）を当てはめる → 3. 数字1つずつ、7本の棒の光り方で読む → 4. 4人の合計で確かめる
(function () {
  'use strict';
  const DIGITS = { 0: ['abcdef'], 1: ['bc'], 2: ['abdeg'], 3: ['abcdg'], 4: ['bcfg'], 5: ['acdfg'], 6: ['acdefg', 'cdefg'], 7: ['abc', 'abcf'], 8: ['abcdefg'], 9: ['abcdfg', 'abcfg'], '-': ['g'], ' ': [''] };
  const SEGS = 'abcdefg';
  // ひな形: 正面から見たときの、数字の中心・高さ・幅・間隔（単位は、左と右の数字の中心どうしの間を836としたもの）
  const SMALL = { h: 69, w: 45, pitch: 74 }, BIG = { h: 93, w: 61, pitch: 117.5 };
  const GROUPS = [{ id: 'left', x: 176, y: 666, ...SMALL }, { id: 'top', x: 592, y: 606, ...SMALL }, { id: 'right', x: 1012, y: 666, ...SMALL }, { id: 'self', x: 594, y: 737, ...BIG }];
  const SLANT = Math.tan(7.5 * Math.PI / 180), TH = 0.17;   // 数字の傾きと、棒の太さ（高さに対して）
  const CELLS = [];
  GROUPS.forEach((g, gi) => { for (let k = 0; k < 4; k++) CELLS.push({ gi, k, cx: g.x + (k - 1.5) * g.pitch, cy: g.y, h: g.h, w: g.w }); });
  // ひな形の中の点。u・v は、数字1つの左上が 0,0・右下が 1,1
  const pt = (c, u, v) => [c.cx - c.w / 2 + u * c.w + (0.5 - v) * c.h * SLANT, c.cy - c.h / 2 + v * c.h];
  const BOX = (() => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; CELLS.forEach(c => [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([u, v]) => { const [x, y] = pt(c, u, v); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); })); return { x0, y0, x1, y1 }; })();
  // 棒ごとの見る点（棒の真ん中の6割）と、いつも光らない2つの穴
  const TX = TH * SMALL.h / SMALL.w / 2, TY = TH / 2, AT = [0.22, 0.36, 0.5, 0.64, 0.78];
  const mix = (a, b, t) => a + (b - a) * t;
  const SAMP = {
    a: AT.map(t => [mix(TX, 1 - TX, t), TY]), g: AT.map(t => [mix(TX, 1 - TX, t), 0.5]), d: AT.map(t => [mix(TX, 1 - TX, t), 1 - TY]),
    f: AT.map(t => [TX, mix(TY, 0.5, t)]), b: AT.map(t => [1 - TX, mix(TY, 0.5, t)]), e: AT.map(t => [TX, mix(0.5, 1 - TY, t)]), c: AT.map(t => [1 - TX, mix(0.5, 1 - TY, t)])
  };
  const HOLES = [[0.5, 0.29], [0.5, 0.71]];

  // ---- 行列（3×3。最後の1つは1） ----
  const app = (H, x, y) => { const w = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      if (Math.abs(M[p][i]) < 1e-12) return null;
      [M[i], M[p]] = [M[p], M[i]];
      for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; if (f) for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  // 対応する点の組 [x,y,X,Y,重み] から、x,y → X,Y の変換を最小二乗で出す（affine なら遠近なし）。数の大きさをそろえてから解く
  function fit(ps, affine) {
    const norm = (ix, iy) => { let sx = 0, sy = 0, s = 0; ps.forEach(p => { sx += p[ix]; sy += p[iy]; }); sx /= ps.length; sy /= ps.length; ps.forEach(p => { s += Math.hypot(p[ix] - sx, p[iy] - sy); }); return [sx, sy, Math.SQRT2 * ps.length / (s || 1)]; };
    const [ax, ay, as] = norm(0, 1), [bx, by, bs] = norm(2, 3), n = affine ? 6 : 8;
    const A = Array.from({ length: n }, () => new Array(n).fill(0)), B = new Array(n).fill(0);
    ps.forEach(p => {
      const x = (p[0] - ax) * as, y = (p[1] - ay) * as, X = (p[2] - bx) * bs, Y = (p[3] - by) * bs, w = p[4] === undefined ? 1 : p[4];
      const r1 = [x, y, 1, 0, 0, 0, -x * X, -y * X], r2 = [0, 0, 0, x, y, 1, -x * Y, -y * Y];
      for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += w * (r1[i] * r1[j] + r2[i] * r2[j]); B[i] += w * (r1[i] * X + r2[i] * Y); }
    });
    if (!affine) { A[6][6] += 1e-3 * ps.length; A[7][7] += 1e-3 * ps.length; }   // 遠近の強さは、はっきり見えるときだけ使う
    const h = solve(A, B); if (!h) return null;
    const N = [...h, ...(affine ? [0, 0] : []), 1];
    // 元の大きさに戻す: inv(Tb)・N・Ta
    const Ta = [as, 0, -as * ax, 0, as, -as * ay, 0, 0, 1], Tb = [1 / bs, 0, bx, 0, 1 / bs, by, 0, 0, 1];
    const H = mul(mul(Tb, N), Ta); return Math.abs(H[8]) < 1e-12 ? null : H.map(v => v / H[8]);
  }
  const mul = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]); return o; };
  function inv(m) {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    if (Math.abs(D) < 1e-18) return null;
    const o = [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D); return o.map(v => v / o[8]);
  }

  // ---- 1. 黒い所の、細くて赤い光を拾う ----
  // 色が赤い点（卓の枠のオレンジは、緑が強いので外れる）と、点ごとの明るさ
  function reds(img) {
    const { width: w, height: h, data: D } = img, n = w * h, mx = new Uint8Array(n), L = [];
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const r = D[p], g = D[p + 1], b = D[p + 2], m = g > b ? g : b, lo = g < b ? g : b, s = r - m; mx[i] = r > m ? r : m;
      if (r >= 56 && s >= 26 && s >= 0.3 * r && g - b <= 0.22 * (r - lo)) L.push(i);
    }
    return { w, h, mx, L };
  }
  // 棒の太さより少し長い D だけ離れた両側が、どちらも暗い点だけを残す（面で赤い物・枠のふちは片側が明るいので外れる）
  function strokes(R, D) {
    const { w, h, mx, L } = R, d = Math.max(1, Math.round(D * 0.71)), ax = [[D, 0], [0, D], [d, d], [d, -d]], X = [], Y = [];
    for (const i of L) {
      const x = i % w, y = (i - x) / w, v = mx[i], th = Math.min(120, v * 0.62);
      for (const [a, b] of ax) { const x1 = x + a, y1 = y + b, x2 = x - a, y2 = y - b; if (x1 < 0 || y1 < 0 || x2 < 0 || y2 < 0 || x1 >= w || y1 >= h || x2 >= w || y2 >= h) continue; if (mx[y1 * w + x1] < th && mx[y2 * w + x2] < th) { X.push(x + 0.5); Y.push(y + 0.5); break; } }
    }
    return { X, Y };
  }
  // 近い点どうしをまとめる（rad の升目で、となり合う升をつなぐ）
  function clusters(P, w, h, rad) {
    const cw = Math.ceil(w / rad) + 1, ch = Math.ceil(h / rad) + 1, C = new Uint8Array(cw * ch), G = new Int32Array(cw * ch).fill(-1), out = [], at = i => Math.floor(P.Y[i] / rad) * cw + Math.floor(P.X[i] / rad);
    for (let i = 0; i < P.X.length; i++) C[at(i)] = 1;
    for (let i = 0; i < C.length; i++) {
      if (!C[i] || G[i] >= 0) continue;
      const id = out.length, st = [i]; G[i] = id; out.push({ X: [], Y: [] });
      while (st.length) { const j = st.pop(), x = j % cw, y = (j - x) / cw; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy, k = b * cw + a; if (a >= 0 && b >= 0 && a < cw && b < ch && C[k] && G[k] < 0) { G[k] = id; st.push(k); } } }
    }
    for (let i = 0; i < P.X.length; i++) { const c = out[G[at(i)]]; c.X.push(P.X[i]); c.Y.push(P.Y[i]); }
    return out.sort((a, b) => b.X.length - a.X.length);
  }
  const pct = (a, q) => a[Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))))];
  const num = (a, b) => a - b;

  // ---- 2. ひな形を当てはめる ----
  // ひな形の棒の線（中心線）。n は線に垂直な向き、c は線の位置、t は線の向き、len は長さ
  const LINES = CELLS.map(ce => {
    const P = { a: [[TX, TY], [1 - TX, TY]], g: [[TX, .5], [1 - TX, .5]], d: [[TX, 1 - TY], [1 - TX, 1 - TY]], f: [[TX, TY], [TX, .5]], b: [[1 - TX, TY], [1 - TX, .5]], e: [[TX, .5], [TX, 1 - TY]], c: [[1 - TX, .5], [1 - TX, 1 - TY]] };
    return [...SEGS].map(s => { const [A, B] = P[s].map(([u, v]) => pt(ce, u, v)), len = Math.hypot(B[0] - A[0], B[1] - A[1]), tx = (B[0] - A[0]) / len, ty = (B[1] - A[1]) / len; return { x: A[0], y: A[1], tx, ty, nx: -ty, ny: tx, len }; });
  });
  // まっすぐな線 v = a + b・u を、内側に外れた点を捨てながら引く（side: -1 上のふち・1 下のふち）
  function edge(us, vs, side, tol) {
    let k = us.map(() => true), a = 0, b = 0;
    for (let it = 0; it < 4; it++) {
      let n = 0, su = 0, sv = 0, uu = 0, uv = 0; us.forEach((u, i) => { if (k[i]) { n++; su += u; sv += vs[i]; uu += u * u; uv += u * vs[i]; } });
      const d = n * uu - su * su; b = n > 2 && Math.abs(d) > 1e-9 ? (n * uv - su * sv) / d : 0; b = Math.max(-0.35, Math.min(0.35, b)); a = n ? (sv - b * su) / n : 0;
      const rs = us.map((u, i) => (vs[i] - a - b * u) * side), top = Math.max(...rs.filter((r, i) => k[i])); k = rs.map(r => r > Math.min(-tol, top - tol * 1.6)); if (k.filter(Boolean).length < 2) break;
    }
    return u => a + b * u;
  }
  // 点のかたまり → ひな形からの変換。turn は上下が逆さの写真。ななめに見た分は、いくつかの傾け方から始めて、いちばん合う物を取る
  function align(c, turn) {
    const n = c.X.length, take = cap => { const st = Math.max(1, n / cap), x = [], y = []; for (let i = 0; i < n; i += st) { x.push(c.X[Math.floor(i)]); y.push(c.Y[Math.floor(i)]); } return { X: x, Y: y, m: x.length }; }, big = take(4000), few = take(700);
    const { X, Y, m } = big, ax = X.reduce((a, b) => a + b, 0) / m, ay = Y.reduce((a, b) => a + b, 0) / m;
    let xx = 0, xy = 0, yy = 0; for (let i = 0; i < m; i++) { const u = X[i] - ax, v = Y[i] - ay; xx += u * u; xy += u * v; yy += v * v; }
    let th = 0.5 * Math.atan2(2 * xy, xx - yy); if (turn) th += Math.PI;
    const co = Math.cos(th), si = Math.sin(th), P = [], Q = [];
    for (let i = 0; i < m; i++) { const u = X[i] - ax, v = Y[i] - ay; P.push(u * co + v * si); Q.push(-u * si + v * co); }
    const sq = Q.slice().sort(num), q0 = pct(sq, 0.003), q1 = pct(sq, 0.997), sp0 = P.slice().sort(num), span = pct(sp0, 0.997) - pct(sp0, 0.003), ratio = span / (q1 - q0 || 1);
    if (span < 60 || ratio < 1.8 || ratio > 14) return null;
    let best = null;
    // sh＝横ずれ（ななめ上から見た傾き）、pk＝左右の遠近（左が近いと＋）
    for (const [sh, pk] of STARTS) {
      const sp = P.map((p, i) => p - sh * Q[i]).sort(num), p0 = pct(sp, 0.003), p1 = pct(sp, 0.997), qm = (q0 + q1) / 2, qh = (q1 - q0) / 2;
      const im = (sx, sy) => { const q = qm + sy * qh * (1 - sx * pk), p = (sx < 0 ? p0 : p1) + sh * q; return [sx < 0 ? BOX.x0 : BOX.x1, sy < 0 ? BOX.y0 : BOX.y1, ax + p * co - q * si, ay + p * si + q * co]; };
      const H = rough(fit([im(-1, -1), im(1, -1), im(-1, 1), im(1, 1)], !pk), few), a = H && fine(H, few, 6, ax, ay, span);
      if (a && (!best || a.fit > best.fit)) best = { ...a, by: [sh, pk] };
      if (best && best.fit > 0.97) break;
    }
    if (!best || best.fit < 0.55) return null;
    const f = fine(best.H, big, 8, ax, ay, span); return f && { ...f, by: best.by };
  }
  const STARTS = [0, 0.25, -0.25].flatMap(k => [0, 0.35, -0.35, 0.8, -0.8].map(s => [s, k]));
  // まず4つの数字のかたまりに分け、それぞれの四すみを合わせる（大まかに）
  function rough(H, { X, Y, m }) {
    for (let it = 0; it < 5; it++) {
      const K = H && inv(H); if (!K) return null;
      const bag = [[], [], [], []];
      for (let i = 0; i < m; i++) { const [x, y] = app(K, X[i], Y[i]), g = x < 348 ? 0 : x > 840 ? 2 : y < 666 ? 1 : 3, G = GROUPS[g]; if (Math.abs(y - G.y) < G.h * (it < 2 ? 1.1 : 0.8)) bag[g].push([x + (y - G.y) * SLANT, y]); }
      const ps = [];
      bag.forEach((b, gi) => {
        if (b.length < 12) return;
        const G = GROUPS[gi], us = b.map(q => q[0]).sort(num), l = pct(us, 0.015), r = pct(us, 0.985), N = 8, hi = Array.from({ length: N }, () => []); if (r - l < G.pitch) return;
        b.forEach(q => { const k = Math.floor((q[0] - l) / (r - l) * N); if (k >= 0 && k < N) hi[k].push(q); });
        const bu = [], bt = [], bd = []; hi.forEach(q => { if (q.length < 3) return; const v = q.map(z => z[1]).sort(num); bu.push(q.reduce((a, z) => a + z[0], 0) / q.length); bt.push(pct(v, 0.03)); bd.push(pct(v, 0.97)); });
        if (bu.length < 3) return;
        const T = edge(bu, bt, -1, G.h * 0.16), B = edge(bu, bd, 1, G.h * 0.16), W = G.pitch * 1.5 + G.w / 2;
        // 左はしは「−」や1のことがあるので、右はしより軽く見る。左の桁が消えていて幅が足りないときは、使わない
        const wl = r - l > W * 1.6 ? .5 : 0;
        [[l, -1, T(l), -1, wl], [r, 1, T(r), -1, 1], [l, -1, B(l), 1, wl], [r, 1, B(r), 1, 1]].forEach(([uu, sx, vv, sy, w]) => w && ps.push([G.x + sx * W - sy * G.h / 2 * SLANT, G.y + sy * G.h / 2, ...app(H, uu - (vv - G.y) * SLANT, vv), w]));
      });
      if (ps.length < 12) return null;
      H = fit(ps, it < 2 || ps.length < 16);
    }
    return H;
  }
  // つぎに、点を、いちばん近い棒の線へ寄せる（細かく）。fit は、棒の上に乗った点の割合
  function fine(H, { X, Y, m }, times, ax, ay, span) {
    let K = inv(H), good = 0; if (!K) return null;
    const s0 = 2 / span, cx = 594, cy = 690, ts = 1 / 300;
    for (let it = 0; it < times; it++) {
      const A = Array.from({ length: 8 }, () => new Array(8).fill(0)), B = new Array(8).fill(0), lim = it < times / 3 ? 0.3 : 0.2; good = 0;
      for (let i = 0; i < m; i++) {
        const wd = K[6] * X[i] + K[7] * Y[i] + 1, x = (K[0] * X[i] + K[1] * Y[i] + K[2]) / wd, y = (K[3] * X[i] + K[4] * Y[i] + K[5]) / wd;
        let bk = -1, bd = 1e9; for (let k = 0; k < 16; k++) { const ce = CELLS[k], dx = Math.abs(x + (y - ce.cy) * SLANT - ce.cx) / ce.w, dy = Math.abs(y - ce.cy) / ce.h, dd = dx > dy ? dx : dy; if (dd < bd) { bd = dd; bk = k; } }
        if (bd > 0.8) continue;
        let bl = null, be = 1e9; for (const l of LINES[bk]) { const ex = x - l.x, ey = y - l.y, t = ex * l.tx + ey * l.ty, nn = ex * l.nx + ey * l.ny, o = t < 0 ? -t : t > l.len ? t - l.len : 0, e = nn * nn + o * o; if (e < be) { be = e; bl = l; } }
        const h = CELLS[bk].h, e = Math.sqrt(be) / h; if (e > lim) continue;
        good++;
        const w = (1 - (e / lim) ** 2) ** 2 / h, px = (X[i] - ax) * s0, py = (Y[i] - ay) * s0, nc = (bl.nx * (bl.x - cx) + bl.ny * (bl.y - cy)) * ts, row = [bl.nx * px, bl.nx * py, bl.nx, bl.ny * px, bl.ny * py, bl.ny, -nc * px, -nc * py];
        for (let a = 0; a < 8; a++) { const v = row[a] * w; for (let b = 0; b < 8; b++) A[a][b] += v * row[b]; B[a] += v * nc; }
      }
      if (good < m * 0.35) return null;
      A[6][6] += 2e-5 * good; A[7][7] += 2e-5 * good;
      const k = solve(A, B); if (!k) return null;
      // 大きさをそろえた座標から、もとの座標へ戻す
      const K2 = mul(mul([1 / ts, 0, cx, 0, 1 / ts, cy, 0, 0, 1], [...k, 1]), [s0, 0, -s0 * ax, 0, s0, -s0 * ay, 0, 0, 1]); if (Math.abs(K2[8]) < 1e-9) return null;
      K = K2.map(v => v / K2[8]);
    }
    const G = inv(K); return G && { H: G, fit: good / m };
  }

  // ---- 3. 数字を読む ----
  // 光の強さの見方は2つ。明るさ＝光が強すぎて白く写ったときに強い。赤み＝照明の白い映り込みや、暗い写真に強い。写真の点を、まわり4点から出す
  function sampler(img, red) {
    const { width: w, height: h, data: D } = img;
    const at = red ? (x, y) => { const p = (y * w + x) * 4; return 3 * Math.max(0, D[p] - (D[p + 1] + D[p + 2]) / 2); } : (x, y) => { const p = (y * w + x) * 4; return D[p] * 1.2 + D[p + 1] + D[p + 2] * 0.8; };
    return (x, y) => { x -= 0.5; y -= 0.5; const x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return 0; const fx = x - x0, fy = y - y0; return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy; };
  }
  const OPT = Object.entries(DIGITS).flatMap(([d, vs]) => vs.map((v, i) => ({ d, on: [...SEGS].map(s => v.includes(s)), pen: i * 0.12 + (d === ' ' ? 0.5 : d === '-' ? 0.25 : 0) })));
  function readCells(S, H) {
    // 数字1つの棒7本と穴2つの明るさ。du・dv は位置のずれ、ku・kv は大きさ
    const look = (c, du, dv, ku, kv) => {
      const q = (u, v) => { const [x, y] = app(H, ...pt(c, 0.5 + (u - 0.5) * ku + du, 0.5 + (v - 0.5) * kv + dv)); return S(x, y); };
      const lv = []; for (const s of SEGS) { let t = 0; const a = SAMP[s]; for (const [u, v] of a) t += q(u, v); lv.push(t / a.length); }
      return { lv, ho: HOLES.map(([u, v]) => q(u, v)) };
    };
    const out = [];
    GROUPS.forEach((g, gi) => {
      const cs = CELLS.filter(c => c.gi === gi);
      // 4桁の明るさの基準（光る＝明るい方から8本の平均、光らない＝穴の平均）
      const base = L => { const all = L.flatMap(l => l.lv).sort((a, b) => b - a), ho = L.flatMap(l => l.ho).sort((a, b) => a - b); return [all.slice(0, 8).reduce((a, b) => a + b, 0) / 8, ho.slice(0, 6).reduce((a, b) => a + b, 0) / 6]; };
      const cost = (l, hi, lo) => { const d = Math.max(20, hi - lo), z = l.lv.map(v => Math.max(0, Math.min(1.15, (v - lo) / d))), zh = l.ho.map(v => Math.max(0, Math.min(1.15, (v - lo) / d))); const h = zh[0] * zh[0] * 0.6 + zh[1] * zh[1] * 0.6; return OPT.map(o => { let s = o.pen + h; for (let i = 0; i < 7; i++) { const e = o.on[i] ? Math.min(1, z[i]) - 1 : z[i]; s += e * e; } return s; }); };
      // まず4桁いっしょに、ずれと大きさを探す
      let best = null;
      for (const ku of [0.9, 1, 1.1]) for (const kv of [0.93, 1, 1.07]) for (const du of [-0.16, -0.08, 0, 0.08, 0.16]) for (const dv of [-0.1, -0.05, 0, 0.05, 0.1]) {
        const L = cs.map(c => look(c, du, dv, ku, kv)), [hi, lo] = base(L); if (hi - lo < 18) continue;
        const s = L.reduce((a, l) => a + Math.min(...cost(l, hi, lo)), 0) + (du * du + dv * dv) * 2 + (Math.abs(ku - 1) + Math.abs(kv - 1)) * 0.4;
        if (!best || s < best.s) best = { s, ku, kv, du, dv, hi, lo };
      }
      if (!best) { out.push(null); return; }
      // 1桁ずつ、少しだけ動かして、いちばん合う読みを取る
      out.push({ hi: best.hi, lo: best.lo, digits: cs.map(c => {
        let t = OPT.map(() => 9);
        for (const a of [-0.07, 0, 0.07]) for (const b of [-0.05, 0, 0.05]) { const k = cost(look(c, best.du + a, best.dv + b, best.ku, best.kv), best.hi, best.lo), pen = (a * a + b * b) * 6; t = t.map((v, i) => Math.min(v, k[i] + pen)); }
        const by = {}; OPT.forEach((o, i) => { if (by[o.d] === undefined || t[i] < by[o.d]) by[o.d] = t[i]; });
        return Object.entries(by).map(([d, s]) => ({ d, s })).sort((x, y) => x.s - y.s);
      }) });
    });
    return out;
  }
  // 2つの見方のうち、数字の形によく合った方を、4桁ごとに取る
  const bestCost = g => g ? g.digits.reduce((a, d) => a + d[0].s, 0) : 99;
  const pick2 = ([a, b]) => a.map((g, i) => (bestCost(b[i]) < bestCost(g) ? b[i] : g));
  // 4桁の読みの候補（百点単位の数）。左はしは 0・1・「−」・空き（合計が10万点なので、2以上にはならない）
  function numbers(g) {
    if (!g) return [];
    let L = [{ t: '', s: 0 }];
    g.digits.forEach((d, i) => { const ok = d.filter(x => i ? /\d/.test(x.d) || (i < 3 && (x.d === '-' || x.d === ' ')) : /[01 -]/.test(x.d)).slice(0, 4); L = L.flatMap(l => ok.filter(x => !(l.t && /\d/.test(l.t) && !/\d/.test(x.d)) && !(l.t.includes('-') && !/\d/.test(x.d))).map(x => ({ t: l.t + x.d, s: l.s + x.s }))); });
    const seen = {};
    L.forEach(l => { const v = (l.t.includes('-') ? -1 : 1) * Number(l.t.replace(/[- ]/g, '') || 0); if (seen[v] === undefined || l.s < seen[v]) seen[v] = l.s; });
    return Object.entries(seen).map(([v, s]) => ({ v: Number(v), s })).sort((a, b) => a.s - b.s).slice(0, 24);
  }
  // ---- 4. 合計で確かめる ---- total＝4人の合計（百点単位）。合わないとき: 10の倍数だけ足りなければ、場にリーチ棒が残っていることがある（stick）。ほとんど同じくらい合う別の読みで合計がそろえば、そちらを取る（fixed）
  function decide(ns, total) {
    if (ns.some(n => !n.length)) return null;
    const top = ns.map(n => n[0]), sum = top.reduce((a, x) => a + x.v, 0), cost = top.reduce((a, x) => a + x.s, 0), v = top.map(x => x.v), gap = ns.map(n => (n[1] ? n[1].s - n[0].s : 9)), less = total - sum;
    if (!less) return { v, sum, cost, how: 'ok', gap };
    let alt = null;
    for (const a of ns[0]) for (const b of ns[1]) for (const c of ns[2]) { const need = total - a.v - b.v - c.v, d = ns[3].find(x => x.v === need); if (d) { const s = a.s + b.s + c.s + d.s; if (!alt || s < alt.s) alt = { s, v: [a.v, b.v, c.v, d.v] }; } }
    const sticks = less > 0 && less <= 60 && less % 10 === 0 ? less / 10 : 0, more = alt ? alt.s - cost : 9;
    if (more < (sticks ? FIX[0] : FIX[1])) return { v: alt.v, sum: total, cost: alt.s, how: 'fixed', gap, first: v, more };
    return { v, sum, cost, how: sticks ? 'stick' : 'sum', sticks, gap, more, alt: alt && alt.v };
  }
  const FIX = [0.3, 0.7];

  // 数字の盤らしい点のかたまりを、大きい物から順に並べる。D は棒の太さの見当（点）で、盤の幅は D の65倍くらい
  function spots(small) {
    const R = reds(small), out = [];
    for (const D of [20, 15, 11, 8, 6, 4, 3, 2]) {
      const P = strokes(R, D); if (P.X.length < 60) continue;
      for (const c of clusters(P, R.w, R.h, D * 3.6).slice(0, 5)) {
        if (c.X.length < Math.max(50, 14 * D * D)) continue;
        let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0; for (let i = 0; i < c.X.length; i++) { const x = c.X[i], y = c.Y[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        const span = Math.hypot(x1 - x0, y1 - y0); if (span > 18 * D && span < 170 * D) out.push({ ...c, D, span, off: Math.abs(Math.log(span / (65 * D))) });
      }
    }
    return out.sort((a, b) => Math.round(Math.log2(b.span) * 2) - Math.round(Math.log2(a.span) * 2) || a.off - b.off).slice(0, 10);
  }
  // 写真（canvas）を読む。返すのは {ok, left, top, right, self（百点単位）, how, H, …}。見つからなければ {ok:false, why}（none 見つからない・unclear 数字がはっきりしない・cut 端が切れている）
  // how: 'ok' 合計も合う・'fixed' 合計に合わせて直した・'stick' リーチ棒の分だけ足りない（sticks 本）・'sum' 合計が合わない
  // turn: 写真の中での表示の傾き（度）。0＝まっすぐ、±90＝横向き、180＝逆さ
  function read(canvas, opt) {
    const total = (opt && opt.total) || 1000, W = canvas.width, HH = canvas.height, k = Math.min(1, 1200 / Math.max(W, HH));
    const sm = document.createElement('canvas'); sm.width = Math.round(W * k); sm.height = Math.round(HH * k);
    const sc = sm.getContext('2d', { willReadFrequently: true }); sc.imageSmoothingQuality = 'high'; sc.drawImage(canvas, 0, 0, sm.width, sm.height);
    const small = sc.getImageData(0, 0, sm.width, sm.height), full = k === 1 ? small : canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, HH), SS = [sampler(full), sampler(full, true)], kx = W / sm.width, ky = HH / sm.height;
    let best = null, wide = 0;
    for (const c of spots(small)) {
      if (c.span < wide * 0.6) break;   // となりの席の小さく写った表示は、読まない（並びが違うため）
      let a = align(c, false); if (!a || a.fit < 0.9) { const b = align(c, true); if (b && (!a || b.fit > a.fit)) a = b; }
      if (!a) continue;
      if (a.fit > 0.9) wide = Math.max(wide, c.span);
      const H = a.H.map((v, i) => i < 3 ? v * kx : i < 6 ? v * ky : v), g = pick2(SS.map(S => readCells(S, H))), d = decide(g.map(numbers), total); if (!d) continue;
      const score = d.cost + (d.how === 'ok' ? 0 : d.how === 'sum' ? 1.6 : 0.8) + (1 - a.fit) * 6;
      if (!best || score < best.score) best = { score, d, H, g, fit: a.fit };
      if (best.score < 3 && best.d.how === 'ok') break;
    }
    if (!best) return { ok: false, why: 'none' };
    const { d, H, g } = best, cut = best.fit > 0.8 && CELLS.some(c => [[0, 0], [1, 0], [0, 1], [1, 1]].some(([u, v]) => { const [x, y] = app(H, ...pt(c, u, v)); return x < 0 || y < 0 || x > W || y > HH; }));
    if (d.cost > 9 || (cut && d.how !== 'ok')) return { ok: false, why: cut ? 'cut' : 'unclear', cost: d.cost, H0: H, g };
    const [x0, y0] = app(H, 494, 690), [x1, y1] = app(H, 694, 690), turn = Math.round(Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI);
    return { ok: true, left: d.v[0], top: d.v[1], right: d.v[2], self: d.v[3], sum: d.sum, how: d.how, sticks: d.sticks || 0, cost: d.cost, gap: d.gap, more: d.more, alt: d.alt || null, first: d.first || null, H, g, fit: best.fit, turn };
  }

  // 読んだ所を、正面から見た形に直した小さな絵にする（人が見比べる用）
  function face(canvas, H, w) {
    const pad = 26, x0 = BOX.x0 - pad, y0 = BOX.y0 - pad, bw = BOX.x1 - BOX.x0 + pad * 2, bh = BOX.y1 - BOX.y0 + pad * 2, k = w / bw, h = Math.round(bh * k);
    const src = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height), o = document.createElement('canvas'); o.width = w; o.height = h;
    const c = o.getContext('2d'), im = c.createImageData(w, h), D = src.data, W = src.width, HH = src.height;
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p += 4) {
      const [X, Y] = app(H, x0 + (x + 0.5) / k, y0 + (y + 0.5) / k), xi = Math.floor(X - 0.5), yi = Math.floor(Y - 0.5); im.data[p + 3] = 255;
      if (xi < 0 || yi < 0 || xi + 1 >= W || yi + 1 >= HH) continue;
      const fx = X - 0.5 - xi, fy = Y - 0.5 - yi, q = (yi * W + xi) * 4;
      for (let j = 0; j < 3; j++) im.data[p + j] = (D[q + j] * (1 - fx) + D[q + 4 + j] * fx) * (1 - fy) + (D[q + W * 4 + j] * (1 - fx) + D[q + W * 4 + 4 + j] * fx) * fy;
    }
    c.putImageData(im, 0, 0); return o;
  }
  window.YOMI = { read, face, _: { GROUPS, CELLS, pt, app, reds, strokes, clusters, align, spots } };
})();
