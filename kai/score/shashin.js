// 点数入力の「写真で入れる」（2026-12-24 早川麻雀研究会「写真で点数を入れる」）。
// taikai.json の shashin が true の会だけ、score/index.html の loadShashin が読み込む（ほかの会の画面は変わらない）。
// 全自動卓の手元の表示（4人分の点が出る赤い数字。大きい数字がその席の人、左・上・右がほかの3人）の写真を yomi.js で読む。
// 名前は表示に出ないので、人が3人を選ぶ（残りの1人は自動）。選び終わると下の欄に入り、送信はいつものボタンで人が行う。
// Halu雀では、入室で選んだ本人を、大きい数字に先に入れておく（2026-12-25 主催「先に入れる」）。ほかの席の表示を撮ったときは「選び直す」で、大きい数字から選ぶ。
// 写真はこの端末の中だけで読む。送らない・残さない・元の写真を画面に出さない（出すのは、表示の所だけを正面から見た形に直した絵）。
// $・startNow・qround・isLocked・LOCKED_TEXT・dn・fmt・DATA・EDITING・untouched は score/index.html のもの、HEYA は heya.js（Halu雀だけ）
(() => {
  const POS = [['self', '大きい数字'], ['right', '右の数字'], ['top', '上の数字'], ['left', '左の数字']];   // 名前を聞く順
  const MAX = 2400;   // 読む写真の長い辺（点）。これより大きい写真は縮めてから読む
  const WHY = {
    none: '点数の表示を見つけられませんでした。手元の表示に近づいて、正面から撮り直してください。',
    unclear: '数字をはっきり読めませんでした。光の映り込みを避けて、近くから撮り直してください。',
    cut: '表示の端が写真から切れています。4人分の数字が全部入るように、撮り直してください。',
    open: 'この写真を開けませんでした。撮り直すか、別の写真を選んでください。',
    load: '写真を読む部品を読み込めませんでした。少し待ってから、もう一度選んでください。'
  }, BYHAND = '下の欄に手で入れることもできます。';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const btn = (cls, text, f) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', f); return b; };
  const ten = v => (v < 0 ? '−' : '') + fmt(Math.abs(v) * 100);   // 百点単位の数 → 点
  const rows = () => [...document.querySelectorAll('#seats .seat')];
  const total = () => startNow() * 4 / 100;
  let R = null, who = [], done = false, turn = 0;   // R＝読めた4つの点（POS の順・百点単位）と見分け・絵。R.me＝先に入れておいた本人（なければ ''）。R.side＝横向きか逆さに写った表示。who＝選んだ人（POS の順）。done＝欄に入れた後
  // この端末の人（Halu雀の入室で選んだ人）。ほかの会と、まだ選んでいない・見るだけの人なら ''
  const HY = !!(window.HEYA && HEYA.me), me = () => { const p = HY ? HEYA.me(DATA) : ''; return rows().some(r => r.dataset.p === p) ? p : ''; };

  // カメラや写真を開いてから、選び終わるか、やめるまでは「入力中」にする（点棒を打っているときと同じ扱い。#shashin の data-on は、ページの untouched が見る）。
  // しないと、ほかの端末が同じ半荘を先に送ったときに、画面が次の半荘へ進み、この写真の点が次の半荘に入る（2026-12-25 に見つけて直した）
  const hold = on => { if (on) { box.dataset.on = '1'; EDITING = true; } else { delete box.dataset.on; if (untouched()) EDITING = false; } };

  const V = (() => { try { return new URL(document.currentScript.src).search; } catch (e) { return ''; } })();
  let lib = null;
  const loadLib = () => lib || (lib = new Promise((ok, ng) => { const s = document.createElement('script'); s.src = 'yomi.js' + V; s.onload = ok; s.onerror = () => { lib = null; s.remove(); ng(new Error('yomi')); }; document.head.appendChild(s); }));
  loadLib().catch(() => {});

  document.head.appendChild(el('style', '', `
#shashin{margin:14px 0 6px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card2)}
#shashin .sh{font-weight:700;margin:0 0 8px;line-height:1.5}
#shashin .sb{display:flex;flex-wrap:wrap;gap:8px}
#shashin .sb button{flex:1 1 120px;background:var(--card)}
#shashin details{margin:10px 0 0;padding:10px 12px;font-size:.95rem}
#shashin summary{margin:-10px -12px;padding:10px 12px}
#shashin details ul{margin:12px 0 0;padding-left:1.3em}
#shashin .sn{margin:10px 0 0;font-weight:700;line-height:1.6}
#shashin .sn.ok{color:var(--ok)}#shashin .sn.ng{color:var(--ng)}
#shashin canvas{display:block;width:100%;max-width:480px;height:auto;margin:10px auto 0;border-radius:8px;background:#000}
#shashin .sg{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px;margin:10px 0}
#shashin .sg>div{border:1px solid var(--line);border-radius:8px;background:var(--card);padding:6px 8px;text-align:center;line-height:1.45;overflow-wrap:anywhere}
#shashin .sg .g-top,#shashin .sg .g-self{grid-column:1/3;justify-self:center;width:60%}
#shashin .sg b{display:block;font-size:1.2rem;font-variant-numeric:tabular-nums;white-space:nowrap}
#shashin .sg .g-self b{font-size:1.5rem}
#shashin .sg .now{border:3px solid var(--accent);padding:4px 6px}
#shashin .an{white-space:nowrap}
#shashin .ss{margin:4px 0 0;font-size:.95rem;line-height:1.6;text-wrap:pretty}
#shashin .sq{font-weight:700;margin:12px 0 8px;text-wrap:balance}
#shashin .sc{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
#shashin .sc button{min-height:50px;padding:8px;background:var(--accent);color:var(--accent-fg);overflow-wrap:anywhere}
#shashin .sb.end{margin-top:12px}
@media (max-width:319px){#shashin .sg>div{padding:6px 2px}#shashin .sg .now{padding:4px 0}}`));

  const box = el('div'); box.id = 'shashin'; box.hidden = true;
  const file = cam => { const i = el('input'); i.type = 'file'; i.accept = 'image/*'; if (cam) i.setAttribute('capture', 'environment'); i.hidden = true; i.addEventListener('change', () => { const f = i.files && i.files[0]; i.value = ''; take(f); }); i.addEventListener('cancel', () => { if (!R) hold(false); }); return i; };
  const f1 = file(true), f2 = file(false), pick = el('div', 'sb'), how = el('details'), note = el('div', 'sn'), res = el('div');
  pick.append(btn('ghost', 'カメラで撮る', () => { hold(true); f1.click(); }), btn('ghost', '写真を選ぶ', () => { hold(true); f2.click(); }));
  how.append(el('summary', '', '撮り方'), el('ul'));
  ['点棒を全部しまってから撮ります。場のリーチ棒は、トップの人がしまいます。',
    '手元の表示を、4人分の赤い数字が画面いっぱいに入るように、正面から撮ります。',
    'どの席の表示でも読めます。いちばん大きい数字が、その席の人の点です。',
    HY && '大きい数字には、入室で選んだ名前が先に入ります。ほかの席を撮ったときは「選び直す」を押します。',
    '撮った後にこの画面が最初に戻ったときは、いつものカメラで撮ってから「写真を選ぶ」を押します。',
    '写真はこの端末の中だけで読みます。どこにも送りません。'].filter(Boolean).forEach(t => how.lastChild.appendChild(el('li', '', t)));
  note.setAttribute('aria-live', 'polite'); note.hidden = true;
  const sh = el('p', 'sh', '写真で入れる'); sh.append(el('wbr'), el('span', 'an', '（卓の点数を撮る）'));
  box.append(sh, pick, f1, f2, how, note, res);
  $('seats').before(box);

  const say2 = (t, ok) => { note.textContent = t; note.className = 'sn ' + (ok ? 'ok' : 'ng'); note.hidden = !t; };

  // 写真を開いて、長い辺が MAX までの canvas にする（スマホの写真の向きは、ブラウザが直して描く）
  async function open(f) {
    const u = URL.createObjectURL(f), i = new Image();
    try {
      await new Promise((ok, ng) => { i.onload = ok; i.onerror = ng; i.src = u; });
      const k = Math.min(1, MAX / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
      const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(u); }
  }
  async function take(f) {
    if (!f) { if (!R) hold(false); return; }
    if (isLocked(qround.value)) { hold(false); say2(LOCKED_TEXT, false); return; }
    const no = ++turn;   // 続けて選んだときは、後の写真だけを使う
    R = null; who = []; done = false; hold(true); draw(); say2('写真を読み取っています…', true);
    const ng = why => { if (no === turn) { hold(false); say2(WHY[why] + BYHAND, false); } };
    await new Promise(r => setTimeout(r, 40));   // 上の1文を先に出す（読む間は画面が止まるため）
    try { await loadLib(); } catch (e) { ng('load'); return; }
    let c, a;
    try { c = await open(f); } catch (e) { ng('open'); return; }
    if (no !== turn) return;
    try { a = YOMI.read(c, { total: total() }); } catch (e) { a = { ok: false, why: 'none' }; }
    if (!a.ok) { ng(WHY[a.why] ? a.why : 'none'); return; }
    const order = v => [v[3], v[2], v[1], v[0]];   // yomi.js の並び（左・上・右・大きい数字）→ POS の並び
    // 自分の席から撮れば、自分の表示はまっすぐ、ほかの席の表示は横向きか逆さに写る。45度を超えて傾いた表示では、本人を先に入れず、大きい数字から聞く
    // （合成写真387枚で、写り込んだとなりの席の表示を読んだ物が2枚＝傾き82度と92度。自分の席の表示を読んだ374枚は38度まで。2026-12-25）
    const side = Math.abs(a.turn) > 45;
    R = { v: [a.self, a.right, a.top, a.left], how: a.how, sticks: a.sticks, first: a.first ? order(a.first) : null, pic: YOMI.face(c, a.H, 640), side, me: side ? '' : me() };
    if (R.me) who = [R.me];
    draw();
  }

  // 合計が合わないときに「合計が合う読み方」（yomi.js の alt）を勧めることはしない（合成写真で測ると、4件とも正しい数ではなかった。2026-12-24）。人が写真と見比べて直す
  // 場に残ったリーチ棒をトップに足すときの1人分（同点なら同点の人で分ける。会のルールと同じ）。百点単位で割り切れなければ null
  function stickShare() { const m = Math.max(...R.v), k = R.v.filter(x => x === m).length, each = R.sticks * 10 / k; return Number.isInteger(each) ? { m, k, each } : null; }
  function addSticks() { const s = stickShare(); if (!s) return; R.v = R.v.map(x => x === s.m ? x + s.each : x); R.how = 'added'; R.share = s; if (done) fill(); draw(); }
  function sumNote() {
    const sum = R.v.reduce((a, x) => a + x, 0), S = ten(sum), T = ten(total());
    if (R.how === 'ok') return ['合計は' + S + '点です。', true];
    if (R.how === 'added') return ['リーチ棒の' + ten(R.sticks * 10) + '点を、' + (R.share.k > 1 ? 'トップの同点' + R.share.k + '人に分けて' : 'トップに') + '足しました。合計は' + S + '点です。', true];
    if (R.how === 'fixed') return ['読みにくい数字がありました。「※」の数字を写真と見比べてください。', false, '「※」は、合計が' + T + '点になるように合わせた数字です。'];
    if (R.how === 'stick') return ['合計が' + S + '点です。リーチ棒が' + R.sticks + '本、場に残っていませんか。', false, '残っていれば、トップの人が取ります。残っていなければ読み違いなので、写真と見比べてください。'];
    return ['合計が' + S + '点です（' + T + '点になるはず）。', false, '読み違いがあります。写真と見比べてください。'];
  }

  // 選んだ人の欄に、点を入れる（人が打ったのと同じ処理を通す。残りの1人の自動入力・合計の注意・ポイントの計算は、ページの決まりのまま）
  function fill() {
    const by = Object.fromEntries(who.map((p, i) => [p, R.v[i]]));
    rows().forEach(r => { const i = r.querySelector('input'); if (!(r.dataset.p in by)) return; delete i.dataset.neg; i.value = String(by[r.dataset.p]); i.dispatchEvent(new Event('input', { bubbles: true })); });
  }
  function choose(p) {
    who.push(p);
    if (who.length === 3) { who.push(rows().map(r => r.dataset.p).find(x => !who.includes(x))); done = true; fill(); }
    draw();
    if (done) { box.scrollIntoView({ block: 'start', behavior: 'instant' }); res.querySelector('.sq').focus({ preventScroll: true }); }
  }
  function again() { who = []; done = false; if (R) R.me = ''; draw(); }   // 名前を、大きい数字から選び直す（先に入れた本人も外す）
  // 出している名前と本人（読み直しで変わったかを見る）
  const shown = () => rows().map(r => dn(r.dataset.p)).join('｜') + '｜' + me();
  let seen = '';
  function draw() {
    res.textContent = ''; how.hidden = !!R; seen = shown();
    if (!R) { say2('', true); return; }
    const [t, ok, sub] = sumNote(), s = R.how === 'stick' ? stickShare() : null, tools = el('div', 'sb end');
    say2(t, ok);
    if (sub) res.appendChild(el('p', 'ss', sub));
    res.appendChild(R.pic); R.pic.setAttribute('role', 'img'); R.pic.setAttribute('aria-label', '写真の表示の所（正面から見た形に直した絵）');
    if (s) { const w = el('div', 'sb end'); w.appendChild(btn('ghost', s.k > 1 ? '同点の' + s.k + '人に' + ten(s.each) + '点ずつ足す' : 'トップに' + ten(s.each) + '点を足す', addSticks)); res.appendChild(w); }
    if (done) {
      const q = el('div', 'sq', '下の欄に入れました。名前と点数を確かめて、送信してください。'); q.tabIndex = -1; q.style.outline = 'none'; res.appendChild(q);
      if (!ok) res.appendChild(el('p', 'ss', '写真とちがう数字は、下の欄で消すと、ほかの3人の点から計算して入ります。'));
      tools.append(btn('ghost', '名前を選び直す', again));
      res.appendChild(tools); return;
    }
    const g = el('div', 'sg'), n = who.length;
    [2, 3, 1, 0].forEach(i => {   // 上・左・右・大きい数字 の順に並べる（表示と同じ配置）
      const c = el('div', 'g-' + POS[i][0] + (i === n ? ' now' : '')), w = el('span', '', who[i] ? dn(who[i]) : i === n ? 'だれですか' : POS[i][1]); if (R.me && !i) w.appendChild(el('span', 'an', '（あなた）'));
      c.append(el('b', '', (R.first && R.first[i] !== R.v[i] ? '※' : '') + ten(R.v[i])), w); g.appendChild(c);
    });
    const c = el('div', 'sc'); rows().map(r => r.dataset.p).filter(p => !who.includes(p)).forEach(p => c.appendChild(btn('', dn(p), () => choose(p))));
    const nt = R.me ? '大きい数字が、あなたの点でないときは、「選び直す」を押してください。'
      : R.side ? '表示が横向きか逆さに写っています。ほかの席の表示なら、大きい数字はその席の人の点です。' : '';
    res.append(g, ...(nt ? [el('p', 'ss', nt)] : []), el('div', 'sq', POS[n][1] + '（' + ten(R.v[n]) + '点）の人を選んでください'), c);
    if (n) tools.appendChild(btn('ghost', '選び直す', again));
    tools.appendChild(btn('ghost', 'やめる', () => { turn++; R = null; who = []; hold(false); draw(); }));
    res.appendChild(tools);
  }

  // 使えるのは、名前だけの欄が4人分出ているときだけ（席を選ぶ欄・くじの前の枠の番号・確定した半荘では出さない）
  function usable() { const r = rows(); return r.length === 4 && r.every(x => x.dataset.p && !x.querySelector('select')) && !isLocked(qround.value); }
  let at = qround.value, hand = false;   // at＝いま出している半荘、hand＝人が半荘を選び直した
  document.addEventListener('change', e => { if (e.target === qround) hand = true; }, true);
  function sync() {
    const moved = at !== qround.value, end = done || (moved && !hand); at = qround.value; hand = false; box.hidden = !usable();
    // 使い終わった写真と、選びかけのまま手で打って送った写真（画面が自分で次の半荘へ進んだとき）を、しまう
    if (end) { R = null; who = []; done = false; delete box.dataset.on; draw(); return; }
    if (box.dataset.on) EDITING = true;   // 選んでいる間に、人が半荘を選び直した。続けて選べるように、入力中のままにする
    if (!R) { if (moved) draw(); return; }   // 読めなかった知らせは、読み直しだけでは消さない
    // 選んでいる途中で、名前の並びや本人が変わったら、大きい数字から選び直す
    if ((R.me && R.me !== me()) || who.some(p => !rows().some(r => r.dataset.p === p))) again(); else draw();
  }
  // 入力中は欄が作り直されないので、読み直しや、本人の選び直しで名前が変わったことは、score/index.html の render と heya.js が 'names' で知らせる
  function names() {
    if (!R || shown() === seen) return;
    rows().forEach(r => { const n = r.querySelector('.nm'), p = r.dataset.p; if (n && p) { n.textContent = dn(p); r.querySelector('input').setAttribute('aria-label', dn(p) + 'の点棒（百点単位）'); } });
    if (done) seen = shown(); else if (R.me && R.me !== me()) again(); else draw();
  }
  $('seats').addEventListener('names', names);
  new MutationObserver(sync).observe($('seats'), { childList: true });
  box.hidden = !usable();
})();
