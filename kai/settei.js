// 点数の設定（持ち点・返し点・順位点・ハコ下・罰符・差しウマ・チップ・端数）を、画面から変えられるようにする部品（2026-12-24 早川麻雀研究会
// 「点数の設定を変えられるようにして／差しウマ、持つ点、返す点、チップありなし、チップ枚数／ルールの上段に入れて」、Halu雀「一人ウキ、二人ウキ、三人ウキ、ハコ下あり、なし、もつけて」
// 「ハコ下になったら罰符も設定できるようにして」、2026-12-25「毎回半荘結果で点数を五捨六入か、そのままか／最終結果で行うか選べて集計するように」）。
// taikai.json の settei が true の会（半荘の数を決めない会 jiyu だけ）の、トップ・点数入力・個人成績・オーラスと、会のルールのページが読む。ほかの会は読まない。
// 置き場と決まりの説明は kai/README.md の「点数の設定を変えられる会」。計算は tools/kekka.py の「点数の設定」の関数と同じ（どちらかを直したら、もう片方も直す）。
// 直したら、読む8ページ（index・score・kojin・oras と、g/halujan/ の rule・rule4・tensu・tensu4）の ?v= を上げる（ブラウザに残った古い部品を使わせない）。
//
// 置き場: 受け口の名簿のうち、人が使わない番号（この会の人は P1〜P4 だけ）。受け口（gas/Code.gs）を入れ替えずに済み、点数と同じ返事で届くので、点数と設定がずれない。1つ20字まで。
//   P5〜P8 は heya.js が使う（入室と、点数の承認）。設定には使わない
//   P10〜P89 「f半荘目から」の設定。P(10＋(f−1)×4) から4つ: ①持ち点,返し点（百点単位。後ろに、ハコ下と罰符） ②順位点 ③④差しウマ（組の順に3つずつ。0＝なし）
//             ①の後ろ: 何もなし＝ハコ下あり・罰符なし、「,1」＝ハコ下なし・罰符なし、「,h,b」＝罰符 b ポイントを1位がもらう（h: ハコ下あり0・なし1）、「,h,b,1」＝飛ばした人がもらう
//             例 f=1: P10「250,300」 P11「15,5,-5,-15」 P12「10,0,0」 P13「0,0,5」。組の順は 1と2・1と3・1と4・2と3・2と4・3と4
//             ②を浮きの人数で変えるときは「w」＋2桁ずつ。1人浮きの2位から下の大きさ、2人浮きの2位から下の大きさ、…の順。
//             例「w010308040408030112」＝1人浮き +12・−1・−3・−8、2人浮き +8・+4・−4・−8、3人浮き +8・+3・+1・−12
//   P90 チップ「あり1／なし0,はじめの枚数,1枚のポイント（0.1単位）」 例「1,20,10」   P91 数えた枚数（P1 から順）例「23,18,20,19」   P92 最後に変えた日時
//   P93 ルールを決めて始めた日時（記録ごとに回を分ける会 heya だけ。heya.js が、始まったかを見る）
//   P94〜P97 飛ばした人（P1〜P4 がハコ下になったとき）。r文字目が r半荘目: 1〜4＝飛ばした人の番号、0＝いない（流局など）、-＝まだ選んでいない。0 と - は、1位が罰符をもらう
//   P98 端数。1＝半荘ごとに五捨六入、2＝最後（完了したとき）に合計を五捨六入、それ以外＝そのまま。1日を通して1つ
// r半荘目に使う設定＝「f半荘目から」のうち、f が r 以下でいちばん大きいもの。なければ taikai.json の start・return・uma（差しウマなし）
window.SETTEI = (() => {
  const CHIP = 'P90', KAZU = 'P91', TOKI = 'P92', HAJI = 'P93', TOBA = 94, HASU = 'P98', LAST = 20;
  const slot = f => [0, 1, 2, 3].map(k => 'P' + (10 + (f - 1) * 4 + k));
  const nums = s => typeof s === 'string' && /^-?\d{1,4}(,-?\d{1,4})*$/.test(s) ? s.split(',').map(Number) : null;
  const PAIRS = {};
  const pairs = n => PAIRS[n] || (PAIRS[n] = Array.from({ length: n }, (_, i) => Array.from({ length: n - 1 - i }, (_, j) => [i, i + 1 + j])).flat());
  const seq = n => Array.from({ length: n }, (_, i) => i);

  // ---- 順位点を浮き（返し点以上の人）の人数で変えるときの表 ----
  // 大きさの並び（1人浮きの2位から下、2人浮きの2位から下、…）から、{ 浮きの人数: 1位からの順位点 } を作る。浮いた順位は ＋、沈んだ順位は −、1位は残り（全員で足すと 0）。
  // だれも浮いていない「0」は、1人浮きと同じ。各ページの umaFor が、この形のまま使う
  function uki(a, n) {
    const t = seq(n - 1).map(k => { const b = a.slice(k * (n - 1), (k + 1) * (n - 1)).map((x, i) => i < k ? x : 0 - x); return [0 - b.reduce((x, y) => x + y, 0)].concat(b); });
    return Object.fromEntries([t[0]].concat(t).map((x, k) => [k, x]));
  }
  const ukiSize = (u, n) => seq(n - 1).flatMap(k => u[k + 1].slice(1).map(Math.abs));
  // はじめに欄へ入れておく大きさ。4人麻雀は日本プロ麻雀連盟の公式ルール、3人麻雀は docs/普段の回_設計.md の「3麻の順位点」
  const UKI = { 4: [1, 3, 8, 4, 4, 8, 3, 1, 12], 3: [10, 20, 0, 20] };

  // ---- 設定を読む ----
  const base = c => ({ from: 0, start: c.start, return: c.return, uma: c.uma.slice(), hako: true, bap: 0, bapw: false, sashi: pairs(c.mode).map(() => 0) });
  // ②順位点。着順だけなら並び、浮きの人数で変えるなら表
  function umaIn(s, n) {
    if (/^w\d+$/.test(s || '')) return s.length === 1 + 2 * (n - 1) ** 2 ? uki(s.slice(1).match(/../g).map(Number), n) : null;
    const u = nums(s);
    return u && u.length === n && u.reduce((x, y) => x + y, 0) === 0 ? u : null;
  }
  const umaOut = (u, n) => Array.isArray(u) ? u.join(',') : 'w' + ukiSize(u, n).map(x => String(x).padStart(2, '0')).join('');
  // 「f半荘目から」の設定。ないか、形がおかしければ null（だれでも書ける置き場なので、形を確かめてから使う）。
  // hako＝ハコ下あり（0点より下も、そのまま計算する）、bap＝ハコ下の人が払う罰符（ポイント。0＝なし）、bapw＝飛ばした人がもらう（false＝1位）
  function ver(c, R, f) {
    const [k1, k2, k3, k4] = slot(f), m = /^(\d{2,3}),(\d{2,3})(?:,(1)|,([01]),([1-9]\d?|100)(,1)?)?$/.exec(R[k1] || ''), u = umaIn(R[k2], c.mode), three = x => { const s = nums(x); return s && s.length === 3 ? s : [0, 0, 0]; };
    if (!m || m[1] < 10 || Number(m[2]) < Number(m[1]) || !u) return null;
    const s = three(R[k3]).concat(three(R[k4]));
    return { from: f, start: m[1] * 100, return: m[2] * 100, uma: u, hako: !m[3] && m[4] !== '1', bap: Number(m[5] || 0), bapw: !!m[6], sashi: pairs(c.mode).map((_, i) => Math.max(0, s[i])) };
  }
  // 端数の扱い。0＝そのまま、1＝半荘ごとに五捨六入、2＝最後に五捨六入
  const hasu = R => { const x = (R || {})[HASU]; return x === '1' ? 1 : x === '2' ? 2 : 0; };
  // 五捨六入。u のきざみにする（点棒は1,000、合計は10＝1ポイント）。半分までは切り捨て。マイナスも、大きさで同じに見る（−1,500 → −1,000）
  const maru = (x, u) => Math.sign(x) * Math.floor((Math.abs(x) + u * 0.4) / u) * u || 0;
  // r半荘目に使う設定。r がなければ、いちばん新しい設定。maru＝点棒を半荘ごとに五捨六入する（各ページの calcRaw が見る）
  let CC = null, CR = null, CA = {};
  function at(c, R, r) {
    R = R || {};
    if (c !== CC || R !== CR) { CC = c; CR = R; CA = {}; }
    const n = r === undefined || r === null || r === '' ? LAST : Math.min(Number(r), LAST);
    if (CA[n]) return CA[n];
    let v = null;
    for (let f = n; f > 0 && !v; f--) v = ver(c, R, f);
    return (CA[n] = Object.assign(v || base(c), { maru: hasu(R) === 1 }));
  }
  const same = (a, b) => ['start', 'return', 'uma', 'hako', 'bap', 'bapw', 'sashi'].every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));
  // 設定の並び（1半荘目から順に）。途中で変えていなければ1つ。同じ設定が続く所は1つにまとめる
  function vers(c, R) {
    const out = seq(LAST).map(i => ver(c, R || {}, i + 1)).filter(Boolean);
    if (!out.length || out[0].from > 1) out.unshift(Object.assign(base(c), { from: 1 }));
    return out.filter((v, i) => !i || !same(v, out[i - 1]));
  }
  // いま打っている（次に入れる）半荘の設定。上限まで入っていたら、最後の半荘の設定
  const now = (c, d) => at(c, (d && d.roster) || {}, next(c, d) || done(d).pop() || 1);
  // 点棒の合計とポイントの計算に関わる分（入力中に変わったかを見る）
  const sig = (c, R, r) => { const v = at(c, R, r); return JSON.stringify([v.start, v.return, v.uma, v.hako, v.bap, v.bapw, v.maru]); };
  // 設定の全部（変わったかを見る。飛ばした人は、設定ではないので入れない）
  const all = R => JSON.stringify(Object.keys(R || {}).filter(k => { const i = Number(k.slice(1)); return (i >= 10 && i < TOBA) || k === HASU; }).sort().map(k => [k, R[k]]));
  // 全部の半荘が確定した回（大会設定の locked か、受け口の locked）。設定もチップの枚数も変えられない
  const locks = (c, d) => (c.locked || []).concat((d && d.locked) || []).map(Number);
  const closed = (c, d) => { const l = locks(c, d); return seq(c.prelim).every(i => l.includes(i + 1)); };
  // ルールを決めて始めたか（heya の会だけが使う）
  const begun = d => !!((d && d.roster) || {})[HAJI];
  // チップ。on＝あり、start＝はじめの枚数、rate＝1枚のポイント（0.1単位）、end＝数えた枚数（P1 から順。まだなら null）
  function chip(c, R) {
    const a = nums((R || {})[CHIP]), e = nums((R || {})[KAZU]), ok = !!a && a.length === 3 && a[1] > 0 && a[2] > 0, on = ok && a[0] === 1;
    return { on, start: ok ? a[1] : 20, rate: ok ? a[2] : 10, end: on && e && e.length === c.mode ? e : null };
  }

  // ---- 計算（ポイントは 0.1 単位の整数） ----
  // 差しウマ。組の2人のうち、点棒が多い人が ＋、少ない人が −。同じ点棒なら動かない。返すのは rec.p の並び
  function sashi(c, R, r, rec) {
    const v = at(c, R, r), out = rec.p.map(() => 0), raw = rec.raw || [];
    pairs(c.mode).forEach(([i, j], k) => {
      const a = rec.p.indexOf('P' + (i + 1)), b = rec.p.indexOf('P' + (j + 1)), p = v.sashi[k] * 10;
      if (!p || a < 0 || b < 0 || !Number.isFinite(raw[a]) || !Number.isFinite(raw[b]) || raw[a] === raw[b]) return;
      const w = raw[a] > raw[b] ? p : -p;
      out[a] += w; out[b] -= w;
    });
    return out;
  }
  // 飛ばした人。p が r半荘目にハコ下になったときに選んだ人（'P2' など）。'P0'＝いない（流局など）、''＝まだ選んでいない
  const toba = (R, r, p) => { const x = String((R || {})['P' + (TOBA - 1 + Number(p.slice(1)))] || '').charAt(Number(r) - 1); return /^[0-4]$/.test(x) ? 'P' + x : ''; };
  // 飛ばした人を書く形（名簿の置き場の番号 → 値）。w＝{ ハコ下の人: 選んだ人 }。r文字目だけを替え、変わった番号だけを返す
  function tobaPut(c, R, r, w) {
    const out = {};
    seq(c.mode).forEach(i => {
      const k = 'P' + (TOBA + i), old = String((R || {})[k] || ''), a = old.slice(0, LAST).padEnd(LAST, '-').split(''), v = w['P' + (i + 1)];
      a[r - 1] = v ? v.slice(1) : '-';
      const s = a.join('').replace(/-+$/, '');
      if (s !== old) out[k] = s;
    });
    return out;
  }
  // ハコ下の罰符。半荘が終わった時に0点より下の人が、1人ずつ払う。もらうのは1位（同点なら分ける。割り切れない分は起家に近い方）か、飛ばした人（いなければ1位）。
  // 返すのは rec.p の並び。w＝まだ送っていない選び方（点数入力の欄。なければ受け口の中身を使う）
  function bappu(c, R, r, rec, w) {
    const v = at(c, R, r), raw = rec.raw || [], out = rec.p.map(() => 0);
    if (!v.bap || !raw.length || !raw.every(Number.isFinite)) return out;
    const top = Math.max(...raw), ts = seq(raw.length).filter(i => raw[i] === top);
    let pot = 0;
    raw.forEach((x, i) => {
      if (x >= 0) return;
      const q = v.bapw ? rec.p.indexOf(w ? w[rec.p[i]] : toba(R, r, rec.p[i])) : -1;
      out[i] -= v.bap * 10;
      if (q >= 0 && q !== i) out[q] += v.bap * 10; else pot += v.bap * 10;
    });
    ts.forEach((i, k) => { out[i] += Math.floor(pot / ts.length) + (k < pot % ts.length ? 1 : 0); });
    return out;
  }
  const chipPts = (c, R) => { const k = chip(c, R); return k.end ? Object.fromEntries(k.end.map((v, i) => ['P' + (i + 1), (v - k.start) * k.rate])) : null; };
  // 順位の計算（各ページの prelimStats）に、罰符・差しウマ・チップを足す。st＝人ごとの集計、rs＝数える半荘、last＝最後まで数えるとき（チップも足す）。
  // x.han＝半荘のポイントの合計、x.bap＝罰符の合計、x.sashi＝差しウマの合計、x.chip＝チップ、x.uchi＝内訳に出す物（罰符は、払った人がいるときだけ）
  function add(c, d, st, rs, last) {
    const R = d.roster || {}, xs = Object.values(st), k = last ? chipPts(c, R) : null;
    let used = false, paid = false;
    xs.forEach(x => { x.han = x.total; x.bap = 0; x.sashi = 0; x.chip = 0; });
    rs.forEach(r => Object.values((d.rounds || {})[r] || {}).forEach(rec => {
      if (at(c, R, r).sashi.some(Boolean)) used = true;
      const b = bappu(c, R, r, rec);
      if (b.some(Boolean)) paid = true;
      sashi(c, R, r, rec).forEach((v, i) => { const x = st[rec.p[i]]; if (!x || !x.by[r]) return; x.by[r].bap = b[i]; x.by[r].sashi = v; x.bap += b[i]; x.sashi += v; x.total += b[i] + v; });
    }));
    xs.forEach(x => { if (k) { x.chip = k[x.p] || 0; x.total += x.chip; } x.uchi = { bap: paid, sashi: used, chip: !!k }; });
  }

  // 「最後に五捨六入」で、全部の半荘が確定した（完了した）ときだけ、合計を1ポイントきざみにする。各ページの prelimStats が、順位を決めた後に呼ぶ（順位は、丸める前の合計で決まる）。
  // 丸めて出た差は、1位が引き受ける（1位が同点なら分ける）ので、全員の合計は変わらない。x.hasu＝動いた分
  function fin(c, d, list) {
    if (hasu(d.roster) !== 2 || !closed(c, d)) return;
    const top = list.filter(x => x.rank === 1), rest = list.reduce((a, x) => a + x.total - (x.rank === 1 ? 0 : maru(x.total, 10)), 0), q = Math.floor(rest / top.length);
    list.forEach(x => { const i = top.indexOf(x), v = i < 0 ? maru(x.total, 10) : q + (i < rest - q * top.length ? 1 : 0); x.hasu = v - x.total; x.total = v; });
    if (list.some(x => x.hasu)) list.forEach(x => { x.uchi.hasu = true; });
  }

  // ---- 表示の部品 ----
  const esc = s => String(s).replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  const minus = c => c.sankaku === true ? '▲' : '−';
  const ten = n => n.toLocaleString('ja-JP') + '点';
  const p1 = (c, n) => (n > 0 ? '+' : n < 0 ? minus(c) : '') + (Math.abs(n) / 10).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });   // 0.1単位 → +12.3
  const p0 = (c, n) => (n > 0 ? '+' : n < 0 ? minus(c) : '') + Math.abs(n);   // 順位点（整数）→ +15
  const rateText = k => (k.rate / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 }) + 'pt';
  const oka = (c, v) => (v.return - v.start) * c.mode / 100;
  const nm = (R, i) => (R || {})['P' + (i + 1)] || 'P' + (i + 1);
  const umaText = (c, v) => Array.isArray(v.uma) ? v.uma.map((x, i) => (i + 1) + '位 ' + p0(c, x)).join('・') : seq(c.mode - 1).map(k => (k + 1) + '人浮き ' + v.uma[k + 1].map(x => p0(c, x)).join('/')).join('、');
  const hakoText = v => v.hako ? 'あり' : 'なし', morau = v => v.bapw ? '飛ばした人' : '1位';
  const bapText = v => v.bap ? 'あり（' + v.bap + 'pt・' + morau(v) + 'がもらう）' : 'なし';
  // 浮きの人数ごとの順位点の表。f(順位点, 何番目か)＝出す字。z＝だれも浮いていないことがある（返し点が持ち点より高い）ので、見出しを「0〜1人」にする
  const ukiTable = (c, u, f, z) => '<table class="uk"><thead><tr><th></th>' + seq(c.mode).map(i => '<th scope="col">' + (i + 1) + '位</th>').join('') + '</tr></thead><tbody>'
    + seq(c.mode - 1).map(k => '<tr><th scope="row">' + (z && !k ? '0〜1' : k + 1) + '人<wbr>浮き</th>' + u[k + 1].map((x, i) => '<td>' + f(x, i) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  const sashiList = (c, R, v) => pairs(c.mode).map(([i, j], k) => v.sashi[k] ? nm(R, i) + ' と ' + nm(R, j) + ' ' + v.sashi[k] + 'pt' : '').filter(Boolean);
  const chipText = k => k.on ? 'あり（1人' + k.start + '枚・1枚 ' + rateText(k) + '）' : 'なし';
  const mark = v => '<i' + (v < 0 ? ' class="neg"' : '') + '>';
  // 合計の内訳（1人分）。罰符も差しウマもチップも端数もなければ ''。uchiRow は、順位の表の、その人の行の下に足す行（n＝列の数）
  function uchi(c, x) {
    const u = x && x.uchi;
    if (!u || !(u.bap || u.sashi || u.chip || u.hasu)) return '';
    return [['半荘', x.han]].concat(u.bap ? [['罰符', x.bap]] : [], u.sashi ? [['差しウマ', x.sashi]] : [], u.chip ? [['チップ', x.chip]] : [], u.hasu ? [['端数', x.hasu]] : []).map(([t, v]) => '<span class="ud">' + t + ' ' + mark(v) + p1(c, v) + '</i></span>').join(' ');
  }
  // big＝合計が1,000pt以上。その人の合計の字を少し小さくして、狭い画面でも収める
  const uchiRow = (c, x, n) => { const h = uchi(c, x); return h ? '<tr class="uchi' + (Math.abs(x.total) >= 10000 ? ' big' : '') + '"><td colspan="' + n + '">' + h + '</td></tr>' : ''; };
  // 半荘ごとの表（人が横）に足す行。罰符（払った半荘だけ）と差しウマは、その半荘の行の下（動かない人・組に入っていない人は空ける）。チップと、最後に五捨六入した端数は、いちばん上（hanChip。xs＝prelimStats の並び）
  const extra = (c, lab, vs) => '<tr class="sa"><th>' + lab + '</th>' + vs.map(v => '<td>' + (v === null ? '' : '<span' + (v < 0 ? ' class="neg"' : '') + '>' + p1(c, v) + '</span>') + '</td>').join('') + '</tr>';
  function hanRows(c, R, by, ps, r) {
    const v = at(c, R, r), on = new Set(pairs(c.mode).flatMap((q, k) => v.sashi[k] ? q.map(i => 'P' + (i + 1)) : [])), b = ps.map(p => (by[p][r] && by[p][r].bap) || null);
    return (b.some(Boolean) ? extra(c, '罰符', b) : '') + (on.size ? extra(c, '差し<wbr>ウマ', ps.map(p => on.has(p) && by[p][r] ? by[p][r].sashi || 0 : null)) : '');
  }
  const hanChip = (c, R, ps, xs) => { const k = chipPts(c, R), h = (xs || []).filter(x => x.uchi && x.uchi.hasu); return (h.length ? extra(c, '端数', ps.map(p => (h.find(x => x.p === p) || {}).hasu || 0)) : '') + (k ? extra(c, 'チップ', ps.map(p => k[p] || 0)) : ''); };
  // 1半荘の罰符と差しウマの1行（「罰符: えのもと ▲10.0・あおき +10.0。差しウマ: あおき +10.0・いのうえ ▲10.0」）。なければ ''
  const moved = (c, R, rec, a) => a.map((x, i) => x ? nm(R, Number(rec.p[i].slice(1)) - 1) + ' ' + p1(c, x) : '').filter(Boolean).join('・');
  function hanLine(c, R, r, rec) {
    const b = moved(c, R, rec, bappu(c, R, r, rec)), s = at(c, R, r).sashi.some(Boolean) ? moved(c, R, rec, sashi(c, R, r, rec)) || '動きなし' : '';
    return [b && '罰符: ' + b, s && '差しウマ: ' + s].filter(Boolean).join('。');
  }
  const HASUT = ['そのまま', '半荘ごとに五捨六入', '最後に五捨六入'];
  // 見出しの下の1行（v＝now で取った設定）
  const sub = (c, R, v) => ten(v.start) + '持ち・' + ten(v.return) + '返し' + (Array.isArray(v.uma) ? '' : '・順位点は浮きの人数で変わる') + (v.hako ? '' : '・ハコ下なし') + (v.bap ? '・罰符' + v.bap + 'pt' : '') + (v.sashi.some(Boolean) ? '・差しウマあり' : '') + (chip(c, R).on ? '・チップ' + chip(c, R).start + '枚' : '') + (hasu(R) ? '・' + HASUT[hasu(R)] : '');
  // 途中で持ち点か返し点を変えた回だけ、半荘ごとの表の見出しに足す文
  const capText = (c, R, r) => { const vs = vers(c, R), v = at(c, R, r); return vs.some(x => x.start !== vs[0].start || x.return !== vs[0].return) ? '・' + ten(v.start) + '持ち' + ten(v.return) + '返し' : ''; };
  // 順位の表の下に出す文。チップありで枚数をまだ数えていない間の1文と、五捨六入の1文（どちらもなければ ''）
  const chipNote = (c, d) => { const R = (d && d.roster) || {}, k = chip(c, R), h = hasu(R), end = closed(c, d); return [!k.on || k.end ? '' : end ? 'チップは、枚数が入っていないので、合計に足していません。' : 'チップは、まだ合計に入っていません。最後に、点数入力のページで枚数を入れます。',
    !h ? '' : h === 1 ? 'ポイントは、半荘ごとに五捨六入しています。' : end ? '合計は、五捨六入してあります。差は1位で合わせました。順位は、五捨六入する前の合計で決めています。' : '合計は、完了したときに五捨六入します。'].filter(Boolean).join('<br>'); };

  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
table tr.uchi td:first-child,html[data-theme] table.jun tr.uchi td:first-child,html[data-theme] table.rk tr.uchi td:first-child,html[data-theme] #tbl tr.uchi td:first-child{width:auto;padding:0 10px 10px 12px;text-align:left;white-space:normal;color:var(--fg);font-family:inherit;font-size:1rem;font-weight:400;line-height:1.5;text-wrap:balance}
table tr:has(+tr.uchi)>td{border-bottom:0}
html[data-theme] table.jun tr:has(+tr.uchi.big)>td:last-child,html[data-theme] table.rk tr:has(+tr.uchi.big)>td:last-child,html[data-theme] #tbl tr:has(+tr.uchi.big)>td:last-child{font-size:1.25rem}
.ud{display:inline-block;margin-right:8px;white-space:nowrap}.ud:last-child{margin-right:0}
.ud i{font-style:normal;font-weight:700;font-variant-numeric:tabular-nums}.ud i.neg{color:var(--ng)}
table.han tr.sa th,html[data-theme] table.han tbody tr.sa th{padding:0 0 8px;font-family:inherit;font-size:1rem;font-weight:400;line-height:1.25;white-space:normal;word-break:keep-all}
table.han tr.sa td,html[data-theme] table.han tr.sa td{padding-top:0}
table.han tr.sa:first-child>*,html[data-theme] table.han tbody tr.sa:first-child>*{padding-top:8px}
table.han tr:has(+tr.sa)>*,html[data-theme] table.han tbody tr:has(+tr.sa)>*{border-bottom:0}
html[data-theme] table.han tr.sa td span{font-size:1rem}
#settei{margin:14px 0 20px}
#settei h2{position:static;margin:0 0 8px;padding:0;background:none;color:var(--fg);border:0;border-radius:0;box-shadow:none;font-size:1.25rem;line-height:1.4}
#settei .sbx{padding:6px 14px 14px;border:1px solid var(--field);border-radius:12px;background:var(--card)}
#settei dl{margin:0 0 14px}
#settei dl>div{display:grid;grid-template-columns:4.6em minmax(0,1fr);gap:0 10px;align-items:baseline;padding:9px 0;border-bottom:1px solid var(--line)}
#settei dt{font-size:1.0625rem;color:var(--muted)}
#settei dd{margin:0;font-size:1.0625rem;line-height:1.55}
#settei dd b{font-size:1.25rem;font-variant-numeric:tabular-nums}
#settei dd .sl{display:block;overflow-wrap:anywhere;word-break:keep-all;text-wrap:balance}
body:has(#settei form) .top{display:none}
#settei .su{display:grid;grid-template-columns:repeat(2,minmax(0,8em));white-space:nowrap}
#settei dl>div.w{grid-template-columns:minmax(0,1fr)}
html table.uk.uk{width:100%;margin:0;border:0;border-collapse:collapse;background:none;table-layout:fixed;font-size:1.0625rem}
html table.uk.uk :is(th,td):is(th,td){padding:7px 1px;border:0;border-top:1px solid var(--line);background:none;color:var(--fg);text-align:right;vertical-align:middle;white-space:nowrap;font-family:inherit;font-weight:700;line-height:1.35;font-variant-numeric:tabular-nums}
html table.uk.uk thead th:is(th){padding:0 1px 4px;border-top:0;color:var(--muted);font-size:1rem;font-weight:400}
html table.uk.uk th:first-child:is(th){width:4.1em;text-align:left;white-space:normal;word-break:keep-all;font-weight:400}
html .tw>table.uk.uk th:first-child:is(th){width:4.4em;padding-left:10px}
html .tw>table.uk.uk :is(th,td):is(th,td):last-child{padding-right:10px}
@media (min-width:390px){html .tw>table.uk.uk th:first-child:is(th){width:6em}}
@media (max-width:359px){html .tw>table.uk.uk{font-size:1rem}html .tw>table.uk.uk th:first-child:is(th){width:4.2em;padding-left:6px}html .tw>table.uk.uk :is(th,td):is(th,td):last-child{padding-right:6px}}
#settei table.uk td{font-size:1.25rem}
#settei .uf{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:4px 8px;align-items:end;margin:0;padding:12px 0 4px}
#settei .uf>p{grid-column:1/-1;margin:0;font-size:1.0625rem;font-weight:700;line-height:1.45}
#settei .uf :is(label,.ul){display:block;margin:0 0 2px;font-size:1rem;font-weight:400;line-height:1.4;white-space:nowrap}
#settei .uf input[type=number]{width:100%;padding:0 4px;text-align:center}
#settei .uf output{display:grid;place-items:center;min-height:56px;border-radius:8px;background:var(--soft);font-size:1.25rem;font-weight:700;font-variant-numeric:tabular-nums}
#settei [hidden]{display:none!important}
#settei .sn{margin:8px 0 0;font-size:1rem;line-height:1.55;color:var(--muted);text-wrap:pretty}
#settei .sm{margin:10px 0 0;font-size:1.0625rem;font-weight:700;line-height:1.5}
#settei .sm:empty{display:none}#settei .sm.ok{color:var(--ok)}#settei .sm.ng{color:var(--ng)}
#settei button,#chipbox button{font-family:inherit;cursor:pointer}
#settei button{min-height:52px;padding:8px 14px;border:1px solid var(--field);border-radius:10px;background:var(--card);color:var(--fg);font-size:1.0625rem;line-height:1.35}
#settei button.go{width:100%;min-height:60px;border:0;background:var(--accent);color:var(--accent-fg);font-size:1.1875rem;font-weight:700}
#settei button:disabled{opacity:.5;cursor:default}
#settei .sb{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:8px}#settei .sb button{padding:8px;word-break:keep-all}
#settei fieldset{min-width:0;margin:14px 0 0;padding:14px 0 0;border:0;border-top:2px solid var(--line)}
#settei legend{float:left;width:100%;margin:0 0 6px;padding:0;font-size:1.125rem;font-weight:700;line-height:1.45}
#settei legend+*{clear:both}
#settei .sf{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;align-items:center;margin:8px 0}
#settei .sf>label{font-size:1.0625rem;font-weight:700;line-height:1.4;overflow-wrap:anywhere}
#settei .sf .un{display:flex;align-items:center;gap:6px;font-size:1.0625rem}
#settei .sf .un>span{min-width:1.6em}
#settei .sq{margin:12px 0 6px;font-size:1.0625rem;font-weight:700;line-height:1.4}
#settei select,#settei input[type=number]{min-height:56px;border:2px solid var(--field);border-radius:8px;background:#fff;color:var(--fg);font-family:inherit;font-size:1.25rem;font-weight:700;font-variant-numeric:tabular-nums}
#settei select{width:min(100%,11.5em);padding:0 8px}
#settei input[type=number]{width:4.6em;padding:0 10px;text-align:right;appearance:textfield;-moz-appearance:textfield}
#settei input::-webkit-inner-spin-button,#settei input::-webkit-outer-spin-button,#chipbox input::-webkit-inner-spin-button,#chipbox input::-webkit-outer-spin-button{-webkit-appearance:none;appearance:none;margin:0}
#settei input[type=number]::placeholder{font-size:1.0625rem;font-weight:400;color:#5d6872;opacity:1}
#settei input.bad{border-color:var(--ng)}
#settei .sr{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#settei .sr label{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;min-height:56px;padding:4px 8px;border:1px solid var(--field);border-radius:10px;background:#fff;font-size:1.125rem;font-weight:700;line-height:1.35;word-break:keep-all;cursor:pointer}
#settei .sr.s1{grid-template-columns:minmax(0,1fr)}
#settei .sr input{width:24px;height:24px;margin:0;accent-color:var(--accent)}
@supports selector(label:has(input)){
#settei .sr input{position:absolute;opacity:0;width:100%;height:100%;cursor:pointer}
#settei .sr label:has(input:checked){border:2px solid var(--accent);background:var(--accent);color:var(--accent-fg)}
#settei .sr label:has(input:checked)::before{content:"✓"}
#settei .sr label:has(input:focus-visible){outline:3px solid var(--focus);outline-offset:2px}
}
#settei details{margin:12px 0 0;padding:0;border:0;background:none}
#settei summary{min-height:48px;font-size:1.0625rem;cursor:pointer}
#settei details ul{margin:0 0 4px;padding-left:1.2em}#settei details li{font-size:1rem;line-height:1.6}
#settei #se-uma{word-break:keep-all;overflow-wrap:anywhere}
@media (max-width:379px){#settei #se-fr .sf{grid-template-columns:minmax(0,1fr)}#settei #se-from{width:100%}}
@media (max-width:359px){#settei .sr label{gap:6px;padding:4px}}
@media (max-width:319px){#settei .sbx{padding:4px 10px 12px}#settei dl>div,#settei .sf{grid-template-columns:minmax(0,1fr)}#settei select{width:100%}#settei .sf .un{justify-content:flex-end}
#settei .sr:not(.s1){grid-template-columns:repeat(2,minmax(0,1fr))}#settei .sr label{gap:4px;padding:4px;font-size:1.0625rem}
#settei .uf.uf{grid-template-columns:repeat(var(--nn),minmax(0,1fr))}
html table.uk.uk tr{display:flex;flex-wrap:wrap}html table.uk.uk :is(th,td):is(th,td){flex:1 1 0;min-width:0;border-top:0}html table.uk.uk th:first-child:is(th){flex:0 0 100%;padding-bottom:0;border-top:1px solid var(--line)}html table.uk.uk thead th:first-child:is(th){display:none}}
#tobabox{margin:4px 0 12px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card2)}
#tobabox[hidden]{display:none}
#tobabox p{margin:0;font-size:1.0625rem;line-height:1.5;word-break:keep-all;overflow-wrap:anywhere}#tobabox .bh{font-weight:700}#tobabox .bl{margin-top:6px}#tobabox .bl:empty{display:none}
#tobabox label{display:block;margin:10px 0 0;font-size:1.0625rem;font-weight:700;line-height:1.45}
#tobabox select{display:block;width:100%;min-height:56px;margin:6px 0 0;padding:0 8px;border:2px solid var(--field);border-radius:8px;background:#fff;color:var(--fg);font-family:inherit;font-size:1.125rem;font-weight:700}
#chipbox[hidden]{display:none!important}
#chipbox .cs{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:10px 0 2px;font-size:1rem;font-weight:700}
#chipbox .cs b{font-size:1.5rem;font-variant-numeric:tabular-nums;white-space:nowrap}#chipbox .cs b.ok{color:var(--ok)}#chipbox .cs b.ok::before{content:"✓ "}
#chipbox input[type=number]{appearance:textfield;-moz-appearance:textfield}
#chipbox .cn{margin:4px 0 6px;line-height:1.55}` }));

  // ---- 受け口 ----
  const NG = '保存先とつながりませんでした（通信）。少し待ってから、もう一度押してください。';
  const ERR = { busy: '混み合っています。少し待ってから、もう一度押してください。' };
  // 読む（各ページの getApi と同じ。読めなければ、少し待って、あと2回まで）。回が違うか読めなければ null
  async function get(c) {
    const u = String(c.api || '').trim();
    if (!u) return null;
    for (let i = 0; i < 3; i++) {
      const ac = typeof AbortController === 'function' ? new AbortController() : null, tm = ac ? setTimeout(() => ac.abort(), 15000) : 0;
      try {
        const r = await fetch(u + '?kai=' + encodeURIComponent(c.kai) + '&t=' + Date.now(), ac ? { cache: 'no-store', signal: ac.signal } : { cache: 'no-store' });
        const j = r.ok ? await r.json() : null;
        if (j && j.ok && j.data && j.data.kai === c.kai) return j.data;
      } catch (e) {} finally { clearTimeout(tm); }
      if (i < 2) await new Promise(ok => setTimeout(ok, 2000 * (i + 1)));
    }
    return null;
  }
  // 書く。b＝{ action, … }（受け口の決まりのまま。gas/Code.gs）
  async function post(c, b) {
    try { const r = await fetch(String(c.api).trim(), { method: 'POST', body: JSON.stringify(Object.assign({ kai: c.kai }, b)) }); return await r.json(); } catch (e) { return { ok: false, error: 'net' }; }
  }
  // 名簿の置き場へ書く（渡した番号だけが変わる。'' は消す）
  const put = (c, names) => post(c, { action: 'roster', names });
  const jst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const tsShort = (c, s) => !s ? '' : s.slice(0, 10) === c.date ? s.slice(11, 16) : Number(s.slice(5, 7)) + '月' + Number(s.slice(8, 10)) + '日 ' + s.slice(11, 16);
  // 点数が入った半荘と、次に入れる半荘（点数入力ページの applyJiyu・nextRound と同じ。上限まで入っていたら ''）
  const done = d => Object.keys((d && d.rounds) || {}).filter(r => /^\d+$/.test(r) && Object.keys(d.rounds[r] || {}).length).map(Number).sort((a, b) => a - b);
  function next(c, d) {
    const rs = done(d), lk = locks(c, d), last = rs.length ? rs[rs.length - 1] : 0, open = r => !rs.includes(r) && !lk.includes(r);
    return last < c.prelim && open(last + 1) ? last + 1 : seq(Math.min(last + 1, c.prelim)).map(i => i + 1).find(open) || '';
  }

  // ---- ルールのページの一番上の欄 ----
  // el＝入れ物（section）、c＝大会設定、onData(受け口の中身 か null)＝読めた・変わったときに呼ぶ（ページの数字を出し直す）。
  // go＝始めるときの形（heya.js）。{ d: 受け口の中身, done(受け口の中身, 先に決まっていたか) }。はじめから入力の欄を出し、「このルールで始める」で書いて done を呼ぶ
  function box(el, c, onData, go) {
    const n = c.mode, half = Math.floor(n / 2), PS = pairs(n);
    let D = null, ST = 'wait', KEY = '', OPEN = false, AT = 0;   // D＝受け口の中身、KEY＝入力の欄を出したときの中身の目印、AT＝読んだ時刻
    const $ = s => el.querySelector(s), R = () => (D && D.roster) || {};
    const key = d => JSON.stringify([all(d.roster), done(d).map(r => [r, Object.values(d.rounds[r])[0].raw]), locks(c, d)]);
    const say = (t, ok) => { const m = $('.sm'); if (!m) return; m.textContent = t; m.className = 'sm ' + (ok ? 'ok' : 'ng'); };
    // 欄の8行。読み込み中も同じ形で出す（読めたときに下の画面が動かないように）。順位点の表は、見出しの下に幅いっぱいで出す
    const lines = a => '<dl>' + ['持ち点', '返し点', '順位点', 'ハコ下', '罰符', '差しウマ', 'チップ', '端数'].map((t, i) => '<div' + (/^<table/.test(a[i]) ? ' class="w"' : '') + '><dt>' + t + '</dt><dd>' + a[i] + '</dd></div>').join('') + '</dl>';
    const UKS = seq(n - 1).flatMap(k => seq(n - 1).map(i => 'se-w' + k + i));   // 浮きの人数ごとの順位点の欄（k＋1人浮きの、i＋2位）
    const ukiNote = (ret, zero) => '浮きは、返し点（' + ten(ret) + '）以上の人です。' + (zero ? 'だれも浮いていないときは、1人浮きと同じです。' : '');

    function view(msg) {
      OPEN = false;
      let h = '<h2 id="settei-h">点数の設定</h2><div class="sbx">';
      if (!D) h += ST === 'wait' ? lines(Array(8).fill('読み込み中…')) + '<button type="button" class="go" disabled>設定を変える</button>' : '<p class="sm ng">いまの設定を読めませんでした（通信）。</p><div class="sb"><button type="button" class="re">もう一度読む</button></div>';
      else {
        const v = now(c, D), k = chip(c, R()), sl = sashiList(c, R(), v), vs = vers(c, R()), o = oka(c, v), end = closed(c, D);
        h += lines(['<b>' + ten(v.start) + '</b>', '<b>' + ten(v.return) + '</b>' + (o ? '<span class="sl">1位に ' + p1(c, o) + ' が付きます</span>' : ''),
          Array.isArray(v.uma) ? '<span class="su">' + v.uma.map((x, i) => '<span>' + (i + 1) + '位 <b>' + p0(c, x) + '</b></span>').join('') + '</span>' : ukiTable(c, v.uma, x => p0(c, x)) + '<p class="sn">' + ukiNote(v.return, o) + '</p>',
          v.hako ? 'あり<span class="sl">0点より下も、そのまま計算</span>' : 'なし<span class="sl">0点より下は、0点として計算</span>', v.bap ? '<b>' + v.bap + 'pt</b><span class="sl">ハコ下の人が、' + morau(v) + 'へ払う</span>' : 'なし', sl.length ? sl.map(s => '<span class="sl">' + esc(s) + '</span>').join('') : 'なし',
          k.on ? '<b>1人' + k.start + '枚</b><span class="sl">1枚 ' + rateText(k) + '</span>' + (k.end ? '<span class="sl">数えた枚数は入力済み</span>' : '') : 'なし',
          HASUT[hasu(R())] + '<span class="sl">' + ['100点を0.1ポイントで計算', '点棒を1,000点きざみにして計算', '完了したときの合計を丸める'][hasu(R())] + '</span>'])
          + (end ? '<p class="sn">この回の点数は確定しています。設定は変えられません。</p>' : '<button type="button" class="go">設定を変える</button>')
          + '<p class="sm" role="status"></p>'
          + (end ? '' : '<p class="sn">だれのスマホからでも変えられます。変えると、' + n + '人全員の計算に使われます。</p>')
          + (R()[TOKI] ? '<p class="sn">最後に変えた時刻 ' + esc(tsShort(c, R()[TOKI])) + '</p>' : '')
          + (vs.length > 1 ? '<details><summary>半荘ごとの設定</summary><ul>' + vs.map((x, i) => '<li>' + span(x.from, vs[i + 1] ? vs[i + 1].from - 1 : 0) + ': ' + esc([ten(x.start) + '持ち・' + ten(x.return) + '返し', '順位点 ' + umaText(c, x), 'ハコ下 ' + hakoText(x), '罰符 ' + bapText(x), '差しウマ ' + (sashiList(c, R(), x).join('、') || 'なし')].join('。')) + '</li>').join('') + '</ul></details>' : '');
      }
      el.innerHTML = h + '</div>';
      if (msg) say(msg, true);
      if ($('.go')) $('.go').addEventListener('click', () => form());
      if ($('.re')) $('.re').addEventListener('click', load);
    }
    const span = (a, b) => b ? (a === b ? a + '半荘目' : a + '〜' + b + '半荘目') : a + '半荘目から';

    // 入力の欄。keep＝打ちかけの中身（ほかの端末で変わって出し直すとき）
    function form(keep) {
      const v = keep || now(c, D), k = keep ? keep.chip : chip(c, R()), rs = done(D), nx = next(c, D), top = nx || rs[rs.length - 1] || 1;
      // 使い始める半荘は、確定した半荘の後だけ
      const froms = seq(top).map(i => top - i).filter(x => !locks(c, D).some(q => q >= x)), from = keep && keep.from !== keep.next && froms.includes(keep.from) ? keep.from : froms[0] || top;
      OPEN = true; KEY = key(D);
      const opt = (x, t, on) => '<option value="' + x + '"' + (on ? ' selected' : '') + '>' + t + '</option>';
      const num = (id, val, a) => '<input type="number" id="' + id + '" inputmode="' + (a.step ? 'decimal' : 'numeric') + '" min="' + a.min + '" max="' + a.max + '" step="' + (a.step || 1) + '" placeholder="' + (a.ph || '') + '" value="' + (val === null || val === undefined ? '' : val) + '">';
      const row = (id, lab, inp, un) => '<div class="sf"><label for="' + id + '">' + lab + '</label><span class="un">' + inp + (un ? '<span>' + un + '</span>' : '') + '</span></div>';
      const two = (name, a, b, on) => '<div class="sr"><label><input type="radio" name="' + name + '" value="0"' + (on ? '' : ' checked') + '><span>' + a + '</span></label><label><input type="radio" name="' + name + '" value="1"' + (on ? ' checked' : '') + '><span>' + b + '</span></label></div>', yn = (name, on) => two(name, 'なし', 'あり', on);
      const hs = keep ? keep.hasu : hasu(R()), saOn = keep ? keep.saOn : v.sashi.some(Boolean), jun = Array.isArray(v.uma), u0 = jun ? v.uma : c.uma, uk = jun ? uki(UKI[n], n) : v.uma;   // 選んでいない方の欄には、はじめの数字を入れておく
      el.innerHTML = '<h2 id="settei-h" tabindex="-1">' + (go ? 'ルールを決める' : '点数の設定を変える') + '</h2><form class="sbx" novalidate>'
        + '<div class="sf"><label for="se-start">持ち点</label><select id="se-start">' + steps(v.start).map(x => opt(x, ten(x), x === v.start)).join('') + '</select></div>'
        + '<div class="sf"><label for="se-ret">返し点</label><select id="se-ret">' + steps(v.return).map(x => opt(x, ten(x), x === v.return)).join('') + '</select></div>'
        + '<p class="sn" id="se-oka"></p>'
        + '<fieldset><legend>順位点（ウマ）</legend>' + two('se-uk', '着順<wbr>だけ', '浮きの<wbr>人数で<wbr>変える', !jun)
        + '<div id="se-ju">' + seq(half).map(i => row('se-u' + i, (i + 1) + '位と' + (n - i) + '位', num('se-u' + i, u0[i], { min: 0, max: 100, ph: '0' }), 'pt')).join('') + '<p class="sn" id="se-uma"></p></div>'
        + '<div id="se-ukl"><p class="sn" id="se-ukn"></p>' + seq(n - 1).map(k => '<div class="uf" role="group" aria-label="' + (k + 1) + '人浮き" style="--n:' + n + ';--nn:' + (n > 3 ? 2 : n) + '"><p>' + (k + 1) + '人浮き</p><div><span class="ul">1位</span><output id="se-w' + k + '"></output></div>'
          + seq(n - 1).map(i => '<div><label for="se-w' + k + i + '">' + (i + 2) + '位 ' + (i < k ? '+' : minus(c)) + '</label>' + num('se-w' + k + i, Math.abs(uk[k + 1][i + 1]), { min: 0, max: 99, ph: '0' }) + '</div>').join('') + '</div>').join('')
        + '<p class="sn">2位から下の数字を入れます。1位は、全員で足して0になるように、自動で決まります。</p></div></fieldset>'
        + '<fieldset><legend>ハコ下（0点より下の分）</legend>' + yn('se-ha', v.hako) + '<p class="sn" id="se-han"></p></fieldset>'
        + '<fieldset><legend>ハコ下の罰符</legend>' + yn('se-ba', v.bap > 0) + '<div id="se-bal"><p class="sn">半荘が終わった時に0点より下の人が、1人ずつ払います。</p>'
        + row('se-b0', '払うポイント', num('se-b0', v.bap || 10, { min: 1, max: 100 }), 'pt') + '<p class="sq">もらう人</p>' + two('se-bw', '1位', '飛ば<wbr>した<wbr>人', v.bapw) + '<p class="sn" id="se-bwn"></p></div></fieldset>'
        + '<fieldset><legend>差しウマ（2人の間のやりとり）</legend>' + yn('se-sa', saOn) + '<div id="se-sal"><p class="sn">半荘ごとに、着順が下の人が、上の人へ渡すポイントです。やらない組は空けておきます。</p>'
        + PS.map(([i, j], q) => row('se-s' + q, esc(nm(R(), i)) + ' と ' + esc(nm(R(), j)), num('se-s' + q, v.sashi[q] || null, { min: 0, max: 100, ph: 'なし' }), 'pt')).join('') + '</div></fieldset>'
        + '<fieldset><legend>チップ</legend>' + yn('se-ch', k.on) + '<div id="se-chl">' + row('se-c0', 'はじめの枚数（1人）', num('se-c0', k.start, { min: 1, max: 999 }), '枚') + row('se-c1', '1枚のポイント', num('se-c1', k.rate === null ? null : k.rate / 10, { min: 0.1, max: 99.9, step: 0.1 }), 'pt')
        + '<p class="sn">最後に' + n + '人の枚数を数えて、点数入力のページで入れます。増えた分がプラス、減った分がマイナスです。</p></div></fieldset>'
        + '<fieldset><legend>端数（1,000点より小さい分）</legend><div class="sr s1">' + HASUT.map((t, i) => '<label><input type="radio" name="se-hs" value="' + i + '"' + (i === hs ? ' checked' : '') + '><span>' + t + '</span></label>').join('') + '</div><p class="sn" id="se-hsn"></p></fieldset>'
        + '<fieldset id="se-fr"' + (rs.length ? '' : ' hidden') + '><legend>いつから使うか</legend><div class="sf"><label for="se-from">使う半荘</label><select id="se-from">'
        + froms.map(x => opt(x, x === nx ? '次の' + x + '半荘目から' : x + '半荘目から' + (x === 1 ? '（全部）' : ''), x === from)).join('') + '</select></div><p class="sn" id="se-fn"></p></fieldset>'
        + '<p class="sm" role="alert"></p><button type="submit" class="go" style="margin-top:14px">' + (go ? 'このルールで始める' : 'この設定を保存する') + '</button>'
        + (go ? '<p class="sn">始めた後でも、ルールのページで変えられます。</p>' : '<div class="sb"><button type="button" id="se-no">やめる</button><button type="button" id="se-df">最初の設定に<wbr>戻す</button></div>') + '</form>';
      const upd = () => {
        const a = Number($('#se-start').value), b = $('#se-ret');
        if (Number(b.value) < a) { if (![...b.options].some(x => Number(x.value) === a)) b.add(new Option(ten(a), a)); b.value = String(a); }
        const o = (Number(b.value) - a) * n / 100;
        $('#se-oka').textContent = o ? '返し点と持ち点の差の' + n + '人分（' + p1(c, o) + '）が、1位に付きます。' : '返し点と持ち点が同じなので、1位に付く分はありません。';
        const u = uma(), f1 = yes('se-uk');
        $('#se-ju').hidden = f1; $('#se-ukl').hidden = !f1;
        if (f1) { $('#se-ukn').textContent = ukiNote(Number(b.value), o); seq(n - 1).forEach(k => { $('#se-w' + k).textContent = u ? p0(c, u[k + 1][0]) : '？'; }); }
        else $('#se-uma').textContent = u ? umaText(c, { uma: u }) : '0〜100の整数で入れてください。';
        $('#se-han').textContent = yes('se-ha') ? 'マイナスの点棒も、そのまま計算します。' : 'マイナスの人は、0点として計算します。足りない分は、1位から引きます。';
        $('#se-bal').hidden = !yes('se-ba'); $('#se-bwn').textContent = yes('se-bw') ? '点数を送るときに、飛ばした人を選びます。流局などでいないときは、1位がもらいます。' : '1位が同点のときは、分けます。';
        $('#se-sal').hidden = !yes('se-sa'); $('#se-chl').hidden = !yes('se-ch');
        $('#se-hsn').textContent = ['100点を0.1ポイントとして、そのまま計算します。', '毎回の点棒を、1,000点きざみにしてから計算します。500点までは切り捨て、600点からは切り上げです。差は1位で合わせます。', '完了したときに、合計を1ポイントきざみにします。0.5までは切り捨て、0.6からは切り上げです。差は1位で合わせます。'][pick()];
        const f = Number($('#se-from').value), re = rs.filter(r => r >= f);
        $('#se-fn').textContent = (re.length ? '入力済みの' + re.join('・') + '半荘目も、この設定で計算し直します。' : '入力済みの半荘の計算は変わりません。') + (yes('se-ch') ? 'チップと端数は、1日を通して1つの設定です。' : '端数は、1日を通して1つの設定です。');
      };
      $('form').addEventListener('input', () => { el.querySelectorAll('.bad').forEach(x => x.classList.remove('bad')); say('', true); upd(); });
      $('form').addEventListener('change', upd);
      $('form').addEventListener('submit', e => { e.preventDefault(); if (go) begin(); else save(); });
      // PC のホイールで、入力中の数を変えない（点数入力ページと同じ）
      el.querySelectorAll('input[type=number]').forEach(i => i.addEventListener('wheel', () => { if (document.activeElement === i) i.blur(); }, { passive: true }));
      upd();
      if (go) return;
      $('#se-no').addEventListener('click', () => { view(); el.scrollIntoView({ block: 'start' }); });
      $('#se-df').addEventListener('click', () => {
        const b = Object.assign(base(c), { from: Number($('#se-from').value) || from, next: nx, saOn: false, hasu: 0, chip: { on: false, start: 20, rate: 10 } });
        form(b); say('最初の設定（' + ten(b.start) + '持ち・' + ten(b.return) + '返し・ハコ下あり・罰符なし・差しウマなし・チップなし・端数はそのまま）を入れました。使うときは、保存を押してください。', true); $('.sm').scrollIntoView({ block: 'center' });
      });
      $('#settei-h').focus({ preventScroll: true });
      if (!keep) el.scrollIntoView({ block: 'start' });
    }
    // 選べる点（1,000点きざみ）。いまの値がきざみに合わなければ、その値も足す
    const steps = now => { const a = seq(51).map(i => 10000 + i * 1000); if (!a.includes(now)) a.push(now); return a.sort((x, y) => x - y); };
    const yes = name => { const r = $('input[name=' + name + ']:checked'); return !!r && r.value === '1'; };
    const pick = () => { const r = $('input[name=se-hs]:checked'); return r ? Number(r.value) : 0; };
    // 欄の数。空は null、形がおかしければ NaN。小数は1桁まで
    function val(id) {
      const i = $('#' + id), s = i.value.trim(), x = Number(s), q = i.step === '1' ? 1 : 10;
      if (s === '') return i.validity.badInput ? NaN : null;
      return Number.isFinite(x) && x >= Number(i.min) && x <= Number(i.max) && Math.abs(x * q - Math.round(x * q)) < 1e-6 ? Math.round(x * q) / q : NaN;
    }
    const uids = () => yes('se-uk') ? UKS : seq(half).map(i => 'se-u' + i);
    const uma = () => { const a = uids().map(i => { const x = val(i); return x === null ? 0 : x; }); return a.some(Number.isNaN) ? null : yes('se-uk') ? uki(a, n) : a.concat(n % 2 ? [0] : [], a.slice().reverse().map(x => x ? -x : 0)); };
    // 欄の中身。おかしければ err（知らせ）と at（欄の id）
    function read() {
      const u = uma(), baOn = yes('se-ba'), saOn = yes('se-sa'), chOn = yes('se-ch'), b0 = val('se-b0'), s = PS.map((_, q) => val('se-s' + q)), c0 = val('se-c0'), c1 = val('se-c1');
      if (!u) return { err: '順位点は、0〜' + (yes('se-uk') ? 99 : 100) + 'の整数で入れてください。', at: uids().find(i => Number.isNaN(val(i))) };
      if (Array.isArray(u)) { if (u.slice(0, half).some((x, i) => i && x > u[i - 1])) return { err: '順位点は、「1位と' + n + '位」を「2位と' + (n - 1) + '位」より小さくできません。', at: 'se-u0' }; }
      else for (let k = 0; k < n - 1; k++) { const i = u[k + 1].findIndex((x, q, a) => q && x > a[q - 1]); if (i > 0) return { err: (k + 1) + '人浮きの順位点は、' + i + '位が' + (i + 1) + '位より少なくなっています。', at: 'se-w' + k + (i - 1) }; }
      if (baOn && !(b0 >= 1)) return { err: '罰符の払うポイントは、1〜100の整数で入れてください。', at: 'se-b0' };
      if (saOn && s.some(Number.isNaN)) return { err: '差しウマは、0〜100の整数で入れてください。', at: 'se-s' + s.findIndex(Number.isNaN) };
      if (saOn && !s.some(x => x > 0)) return { err: '差しウマをする組に、ポイントを入れてください。しないときは「なし」を押します。', at: 'se-s0' };
      if (chOn && !(c0 >= 1)) return { err: 'チップのはじめの枚数は、1〜999の整数で入れてください。', at: 'se-c0' };
      if (chOn && !(c1 >= 0.1)) return { err: '1枚のポイントは、0.1〜99.9で入れてください（小数は1桁まで）。', at: 'se-c1' };
      return { start: Number($('#se-start').value), return: Number($('#se-ret').value), uma: u, hako: yes('se-ha'), bap: baOn ? b0 : 0, bapw: baOn && yes('se-bw'), sashi: s.map(x => saOn && x > 0 ? x : 0), saOn, hasu: pick(), from: Number($('#se-from').value) || 1, next: next(c, D),
        chip: { on: chOn, start: c0 >= 1 ? c0 : 20, rate: c1 >= 0.1 ? Math.round(c1 * 10) : 10 } };
    }
    const busy = on => el.querySelectorAll('button').forEach(b => { b.disabled = on; });
    const wrong = f => { say(f.err, false); const i = $('#' + f.at); if (i) { i.classList.add('bad'); i.focus(); } };
    // 書く形（名簿の置き場の番号 → 値）。r半荘目からの設定と、チップ
    const four = (names, r, f) => [[f.start / 100, f.return / 100].concat(f.bap ? [f.hako ? 0 : 1, f.bap] : f.hako ? [] : [1], f.bapw ? [1] : []).join(','), umaOut(f.uma, n)].concat([f.sashi.slice(0, 3), f.sashi.slice(3)].map(x => x.some(Boolean) ? x.concat(seq(3 - x.length).map(() => 0)).join(',') : '')).forEach((x, i) => { names[slot(r)[i]] = x; });
    const chipVal = k => [k.on ? 1 : 0, k.start, k.rate].join(',');
    // 始めるとき。最初の設定のままでも、使う数字を全部書く（後で会の最初の設定を変えても、この記録の計算が変わらないように）
    async function begin() {
      const f = read();
      if (f.err) { wrong(f); return; }
      busy(true); say('始めています…', true);
      const d = await get(c);
      if (!d) { busy(false); say(NG, false); return; }
      if (begun(d) || !(d.roster || {}).P1) { go.done(d, true); return; }   // ほかの端末が先に始めたか、記録をやめた
      const t = jst(), names = { [TOKI]: t, [HAJI]: t, [CHIP]: chipVal(f.chip), [HASU]: String(f.hasu) };
      four(names, 1, f);
      const j = await put(c, names);
      if (!j || !j.ok || !j.data) { busy(false); say((j && ERR[j.error]) || NG, false); return; }
      go.done(j.data);
    }
    async function save() {
      const f = read();
      if (f.err) { wrong(f); return; }
      busy(true); say('確かめています…', true);
      const d = await get(c);
      if (!d) { busy(false); say(NG, false); return; }
      if (closed(c, d)) { D = d; onData(D); view(); say('点数が確定しているので、保存していません。', false); return; }   // 開いている間に確定した
      // 欄を開いている間に、ほかの端末から点数か設定が入ったら、打った中身は残して出し直す（「次の◯半荘目」がずれないように）
      if (key(d) !== KEY) { D = d; onData(D); form(f); say('開いている間に、ほかの端末から点数か設定が入りました。内容を確かめて、もう一度押してください。', false); return; }
      D = d;
      const v = now(c, D), k0 = chip(c, R()), was = { on: k0.on, start: k0.start, rate: k0.rate }, chipSame = f.chip.on === was.on && (!was.on || (f.chip.start === was.start && f.chip.rate === was.rate)), h0 = hasu(R()), hasuSame = f.hasu === h0;
      const line = (t, a, b) => a === b ? [] : ['・' + t + ' ' + a + ' → ' + b], sl = x => sashiList(c, R(), x).join('、') || 'なし';
      const ls = [].concat(line('持ち点', ten(v.start), ten(f.start)), line('返し点', ten(v.return), ten(f.return)), line('順位点', umaText(c, v), umaText(c, f)), line('ハコ下', hakoText(v), hakoText(f)), line('罰符', bapText(v), bapText(f)), line('差しウマ', sl(v), sl(f)), chipSame ? [] : line('チップ', chipText(was), chipText(f.chip)), line('端数', HASUT[h0], HASUT[f.hasu]));
      // f.from 半荘目から後の、どこかの半荘の設定が変わるか
      const chg = seq(LAST).map(i => i + 1).some(r => r >= f.from && !same(at(c, R(), r), f)), rs = done(D), re = rs.filter(r => r >= f.from);
      if (!chg && chipSame && hasuSame) { view('変わった所はありません。'); return; }
      const off = re.filter(r => Object.values(D.rounds[r]).some(rec => rec.raw.reduce((a, x) => a + x, 0) !== f.start * n));
      // 飛ばした人がもらう設定を、前の半荘にも使うとき: まだ選んでいない半荘
      const nob = f.bapw ? re.filter(r => Object.values(D.rounds[r]).some(rec => rec.raw.some((x, i) => x < 0 && !toba(R(), r, rec.p[i])))) : [];
      const got = (k0.end || []).reduce((a, x) => a + x, 0), moved = !!k0.end && f.chip.on && f.chip.start !== k0.start && got !== f.chip.start * n;
      const ask = ['点数の設定を変えます。', ls.length ? ls.join('\n') : '・いまと同じ設定を、前の半荘にも使います', chg && rs.length ? '・使う半荘 ' + f.from + '半荘目から' + (re.length ? '（入力済みの' + re.join('・') + '半荘目も計算し直します）' : '') : '', !hasuSame && rs.length && (f.hasu === 1 || h0 === 1) ? '・端数は、入力済みの半荘も計算し直します' : '',
        chg && off.length ? '【注意】' + off.join('・') + '半荘目の点棒の合計が、新しい持ち点の合計（' + ten(f.start * n) + '）と合いません。' : '', chg && nob.length ? '【注意】' + nob.join('・') + '半荘目は、飛ばした人がまだ入っていません。点数入力のページで入れ直すまでは、1位がもらう計算です。' : '', k0.end && !f.chip.on ? '【注意】入力済みのチップの枚数も消えます。' : '', moved ? '【注意】入力済みのチップの枚数の合計（' + got + '枚）が、新しいはじめの枚数の合計（' + f.chip.start * n + '枚）と合いません。' : '', n + '人全員の計算に使われます。よいですか？'].filter(Boolean).join('\n');
      if (!confirm(ask)) { busy(false); say('保存していません。', false); return; }
      const names = { [TOKI]: jst() };
      if (chg) {
        for (let r = f.from; r <= LAST; r++) slot(r).forEach(s => { names[s] = ''; });
        // 前の半荘までの設定と同じなら、置かなくてよい（最初の設定に戻したときは、全部空になる）
        // ただし、始めるときに数字を書いた記録（heya）は、1半荘目からの分をいつも残す
        if (!same(at(c, R(), f.from - 1), f) || (f.from === 1 && begun(D))) four(names, f.from, f);
      }
      if (!chipSame) { names[CHIP] = chipVal(f.chip); if (!f.chip.on) names[KAZU] = ''; }
      if (!hasuSame) names[HASU] = String(f.hasu);
      say('保存しています…', true);
      const j = await put(c, names);
      if (!j || !j.ok || !j.data) { busy(false); say((j && ERR[j.error]) || NG, false); return; }
      D = j.data; AT = Date.now(); onData(D);
      view('✓ 保存しました。ほかの人の画面は、開き直すと変わります。');
      el.scrollIntoView({ block: 'start' });
    }
    async function load() {
      if (OPEN) return;
      AT = Date.now();
      if (!D) { ST = 'wait'; view(); }
      const d = await get(c);
      if (OPEN) return;   // 読んでいる間に入力の欄を開いた（保存のときに、もう一度比べる）
      if (d) D = d; else ST = 'ng';
      view(); onData(D);
    }
    if (go) { D = go.d; form(); return; }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !OPEN && Date.now() - AT >= 60000) load(); });
    return load();
  }

  // ---- 点数入力ページの、罰符の欄（罰符ありで、ハコ下の人がいるときだけ、送信ボタンの上に出す。飛ばした人がもらう設定なら、その人を選ぶ） ----
  // o.cfg()・o.roster()・o.round()・o.rec()＝いまの大会設定・名簿・半荘・その半荘に入っている点数（なければ null）。o.touch()＝人が触ったときに呼ぶ（読み直しで欄を作り直さないように。#tobabox の data-on も付ける）。
  // show(seats, pm) を点棒が変わるたびに、reset() を半荘を替えたときに呼ぶ。pm＝送るときの並び（同じ点棒の人のうち、0.1pt多く取る人が前。罰符の分け方も、この並びで決まる）。送るときは miss()（まだ選んでいないハコ下の人）と put(r)（先に書く名簿の値）を使う
  function tobaBox(before, o) {
    const el = document.createElement('div'); el.id = 'tobabox'; el.hidden = true;
    before.before(el);
    el.addEventListener('focusin', () => { el.dataset.on = '1'; o.touch(); });
    let W = {}, made = '', low = [], SE = [], PM = null;
    const v = () => at(o.cfg(), o.roster(), o.round()), name = p => nm(o.roster(), Number(p.slice(1)) - 1);
    function line() {
      const c = o.cfg(), q = PM || SE.map((_, i) => i), a = [], x = el.querySelector('.bl');
      bappu(c, o.roster(), o.round(), { p: q.map(i => SE[i].p), raw: q.map(i => SE[i].raw) }, W).forEach((b, k) => { a[q[k]] = b; });   // 送る並びで計算して、画面の並びで出す
      x.textContent = v().bapw && low.some(p => !W[p]) ? '' : '罰符: ' + moved(c, o.roster(), { p: SE.map(s => s.p) }, a);
    }
    return {
      show(seats, pm) {
        const c = o.cfg(), full = seats.length === c.mode && seats.every(s => s.p && Number.isFinite(s.raw)), rec = o.rec();
        SE = seats; PM = full && pm ? pm : null; low = full && o.round() && v().bap ? seats.filter(s => s.raw < 0).map(s => s.p) : [];
        el.hidden = !low.length;
        if (!low.length) { made = ''; el.innerHTML = ''; return; }
        if (rec) low.forEach(p => { if (W[p] === undefined) W[p] = toba(o.roster(), o.round(), p); });
        const key = JSON.stringify([low, v().bap, v().bapw, seq(c.mode).map(i => nm(o.roster(), i))]);
        if (key !== made) {
          made = key;
          el.innerHTML = '<p class="bh">ハコ下の罰符 ' + v().bap + 'pt</p>' + (v().bapw ? low.map(p => '<label>' + esc(name(p)) + 'を飛ばした人<select data-p="' + p + '"><option value="">選んでください</option>'
            + seq(c.mode).map(i => 'P' + (i + 1)).filter(q => q !== p).map(q => '<option value="' + q + '">' + esc(name(q)) + '</option>').join('') + '<option value="P0">いない（流局など）</option></select></label>').join('') : '') + '<p class="bl"></p>';
          el.querySelectorAll('select').forEach(s => { s.value = W[s.dataset.p] || ''; s.addEventListener('change', () => { W[s.dataset.p] = s.value; line(); }); });
        }
        line();
      },
      reset() { W = {}; made = ''; low = []; el.hidden = true; el.innerHTML = ''; delete el.dataset.on; },
      miss: () => v().bapw ? low.find(p => !W[p]) || '' : '',
      put: r => at(o.cfg(), o.roster(), r).bapw ? tobaPut(o.cfg(), o.roster(), r, Object.fromEntries(low.map(p => [p, W[p]]))) : {}
    };
  }

  // ---- 点数入力ページの、チップの枚数の欄（チップありのときだけ出す。全部の半荘が確定したら出さない） ----
  // o.cfg()・o.roster()＝いまの大会設定と名簿、o.closed()＝全部の半荘が確定したか、o.data(受け口の中身, 確定していて、しなかった事)＝変わったときに呼ぶ（ページを出し直す）。返す show() を、ページを出し直すたびに呼ぶ
  function chipBox(before, o) {
    const el = document.createElement('details'); el.id = 'chipbox'; el.className = 'card'; el.hidden = true;
    before.before(el);
    let made = '', dirty = false, NEXT = null;   // NEXT＝終わるときの画面（heya.js の step）に置いている間、枚数が決まったら呼ぶ
    const $ = s => el.querySelector(s), ins = () => [...el.querySelectorAll('input')];
    const say = (t, ok) => { const m = $('.msg'); if (m) { m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'ng'); } };
    const vals = () => ins().map(i => { const s = i.value.trim(), x = Number(s); return s === '' ? (i.validity.badInput ? NaN : null) : Number.isInteger(x) && x >= -999 && x <= 9999 ? x : NaN; });
    function build() {
      const c = o.cfg(), R = o.roster(), k = chip(c, R);
      made = JSON.stringify([k, seq(c.mode).map(i => nm(R, i)), c.sankaku]); dirty = false;
      el.innerHTML = '<summary>' + (k.end ? 'チップの枚数（入力済み）' : 'チップの枚数を入れる（最後に1回）') + '</summary><p class="small cn"></p>'
        + seq(c.mode).map(i => '<div class="seat nw"><div class="nm">' + esc(nm(R, i)) + '</div><div class="in"><button type="button" class="sign" aria-label="マイナス" aria-pressed="false">−</button><input type="number" inputmode="numeric" step="1" min="-999" max="9999" placeholder="例 ' + k.start + '" aria-label="' + esc(nm(R, i)) + 'のチップの枚数"><span>枚</span></div><div class="pt"></div></div>').join('')
        + '<div class="cs"><span></span><b></b></div><button type="button" class="primary"></button><div class="msg" aria-live="polite"></div>'
        + (k.end ? '<div class="tools"><button type="button" class="ghost">チップの枚数を取り消す</button></div>' : '');
      ins().forEach((i, q) => {
        if (k.end) i.value = k.end[q];
        i.dataset.pv = i.value;
        i.addEventListener('input', () => { if (i.dataset.neg && /^\d/.test(i.value)) { i.value = '-' + i.value; delete i.dataset.neg; } i.dataset.typed = '1'; delete i.dataset.auto; dirty = true; calc(); });
        i.addEventListener('focus', () => { if (i.dataset.auto) i.select(); });
        i.addEventListener('blur', calc);
        i.addEventListener('wheel', () => { if (document.activeElement === i) i.blur(); }, { passive: true });
        const g = i.parentElement.querySelector('.sign');
        g.addEventListener('mousedown', e => e.preventDefault());   // 押しても欄から抜けない（抜けると自動の数が入り、もう一度押しての取り消しが効かない）
        g.addEventListener('click', () => {
          i.focus(); dirty = true;
          if (i.dataset.auto) { i.value = ''; i.dataset.typed = '1'; delete i.dataset.auto; delete i.dataset.neg; }   // 空けた欄に自動の数が入った後でも、「次に打つ数をマイナスにする」にする
          if (i.value.trim() === '') { if (i.dataset.neg) delete i.dataset.neg; else i.dataset.neg = '1'; }
          else { i.value = String(-Number(i.value)); i.dataset.typed = '1'; delete i.dataset.auto; }
          calc();
        });
      });
      $('.primary').addEventListener('click', send);
      if ($('.ghost')) $('.ghost').addEventListener('click', clear);
      face(); calc();
    }
    // 置いている所に合わせた説明とボタンの文（打ちかけの枚数は変えない）
    function face() {
      const c = o.cfg(), k = chip(c, o.roster());
      $('.cn').textContent = NEXT ? '1人' + k.start + '枚から始めて、1枚 ' + rateText(k) + ' です。' + (c.mode - 1) + '人入れると、残りの1人は自動で入ります。'
        : '全部の半荘が終わったら、' + c.mode + '人の枚数を数えて入れます。1人' + k.start + '枚から始めて、1枚 ' + rateText(k) + ' です。';
      $('.primary').innerHTML = NEXT ? '次へ' : c.mode + '人分のチップを送信する' + (k.end ? '<span style="display:inline-block">（上書き）</span>' : '');
      if ($('.tools')) $('.tools').style.display = NEXT ? 'none' : '';
    }
    // 残る1人を、合計から出す（点数の欄の autoFill と同じ考え方）。1人分の欄に、増えた分のポイントを出す
    function calc(force) {
      const c = o.cfg(), k = chip(c, o.roster()), want = k.start * c.mode, a = ins();
      a.forEach(i => { if (i.dataset.auto) { i.value = i.dataset.typed ? '' : i.dataset.pv; delete i.dataset.auto; } });
      const blank = a.filter(i => i.value.trim() === ''), typed = a.filter(i => i.dataset.typed && i.value.trim() !== '');
      const t = blank.length === 1 ? blank[0] : !blank.length && typed.length === a.length - 1 ? a.find(i => !typed.includes(i)) : null, v0 = vals();
      if (t && (force === true || t !== document.activeElement) && v0.every((x, q) => a[q] === t || Number.isInteger(x))) { t.value = want - v0.reduce((s, x, q) => s + (a[q] === t ? 0 : x), 0); t.dataset.auto = '1'; }
      const v = vals(), full = v.every(Number.isInteger), sum = v.reduce((s, x) => s + (x || 0), 0);
      a.forEach((i, q) => {
        const p = Number.isInteger(v[q]) ? (v[q] - k.start) * k.rate : null, pt = i.closest('.seat').querySelector('.pt'), g = i.parentElement.querySelector('.sign'), neg = !!i.dataset.neg || Number(i.value) < 0;
        i.classList.toggle('auto', !!i.dataset.auto); g.classList.toggle('on', neg); g.setAttribute('aria-pressed', neg ? 'true' : 'false');
        pt.textContent = p === null ? '' : p1(c, p); pt.className = 'pt' + (p < 0 ? ' neg' : '');
      });
      const ok = full && sum === want;
      $('.cs span').textContent = ok ? '合計' : '合計（' + want + '枚になるはず）';
      $('.cs b').textContent = sum + '枚'; $('.cs b').className = ok ? 'ok' : '';
    }
    const lock = on => el.querySelectorAll('button').forEach(b => { b.disabled = on; });
    const back = (d, t, ok) => { dirty = false; made = ''; o.data(d); say(t, ok); };
    async function send() {
      calc(true);
      const c = o.cfg(), k = chip(c, o.roster()), v = vals(), want = k.start * c.mode, sum = v.reduce((s, x) => s + (x || 0), 0);
      if (v.some(Number.isNaN)) return say('枚数は、−999〜9999の整数で入れてください。', false);
      if (v.some(x => x === null)) return say(c.mode + '人全員の枚数を入れてください。', false);
      if (sum !== want && !confirm('枚数の合計が ' + sum + '枚です（' + want + '枚になるはず）。このまま送りますか？')) return say('送るのをやめました。枚数を確かめてください。', false);
      if (NEXT && k.end && String(k.end) === String(v)) return NEXT(false);   // もう入っている枚数のまま進む（送らない）
      lock(true); say('送信中…', true);
      const d = await get(c);
      if (!d) { lock(false); return say(NG, false); }
      const w = chip(c, d.roster), nmv = e => e.map((x, i) => nm(d.roster, i) + ' ' + x + '枚').join('\n');
      if (closed(c, d)) return o.data(d, 'チップの枚数は、送っていません。');   // 打っている間に確定した（欄は消える）
      if (!w.on || w.start !== k.start || w.rate !== k.rate) return back(d, 'ほかの端末から、チップの設定が変わりました。確かめて、もう一度入れてください。', false);
      if (w.end && String(w.end) !== String(v) && !confirm('チップの枚数は、もう入っています。上書きしますか？\n' + nmv(w.end))) { lock(false); return say('送るのをやめました。', false); }
      const j = await put(c, { [KAZU]: v.join(',') });
      if (!j || !j.ok || !j.data) { lock(false); return say((j && ERR[j.error]) || NG, false); }
      back(j.data, c.mode + '人分のチップを記録しました。', true);
      if (NEXT) NEXT(true);
    }
    async function clear() {
      if (!confirm('チップの枚数を取り消しますか？')) return;
      lock(true);
      // 出していた枚数のままのときだけ取り消す（ほかの端末で直した後か、確定した後のことがある）
      const c = o.cfg(), was = String(chip(c, o.roster()).end), d = await get(c);
      if (!d) { lock(false); return say(NG, false); }
      if (closed(c, d)) return o.data(d, 'チップの枚数は、取り消していません。');
      if (String(chip(c, d.roster).end) !== was) return back(d, 'ほかの端末から、チップの枚数が変わっていました。確かめて、もう一度押してください。', false);
      const j = await put(c, { [KAZU]: '' });
      if (!j || !j.ok || !j.data) { lock(false); return say((j && ERR[j.error]) || NG, false); }
      back(j.data, 'チップの枚数を取り消しました。', true);
    }
    return {
      show() {
        const c = o.cfg(), R = o.roster(), k = chip(c, R);
        el.hidden = !k.on || o.closed();
        if (el.hidden) { made = ''; dirty = false; el.innerHTML = ''; return; }
        // 打ちかけの間は作り直さない（設定が変わっていれば、送るときに知らせる）
        if (!dirty && made !== JSON.stringify([k, seq(c.mode).map(i => nm(R, i)), c.sankaku])) build();
      },
      // f＝終わるときの画面に置いた（枚数が決まったら呼ぶ。送ったときは true）、null＝元の所に戻した
      fin(f) { NEXT = f; if (!el.hidden) { face(); say('', true); } }
    };
  }

  return { at, now, sig, chip, chipPts, sashi, bappu, add, fin, hasu, maru, uchi, uchiRow, hanRows, hanChip, hanLine, sashiList, morau, ukiTable, sub, capText, chipText, chipNote, rateText, box, tobaBox, chipBox, closed, begun, get, post, jst, done };
})();
