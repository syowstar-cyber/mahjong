// Halu雀（2026-12-24 主催「トップには今日のメンバーを選択できる画面にする／１人が４人もしくは３人を選択し確定したら、QRが表示され記録がスタートされる／
// 他の３人、もしく２人はそのQRを読んでその記録に入る／ルールを設定し、確定したら点数記録の画面／完了すると本日の結果がでる／この結果はHalu雀として残っていく」、
// 2026-12-25「QRで参加するとき選ばれた４人、もしくは３人の誰ですか？と入室の時に聞きそこで人を特定する／最後に参加した４人、３人が点数を承認したら正式な履歴として残るように」）。
// taikai.json に "heya"（受け口の回の名前の頭）がある会だけの、トップ・点数入力・個人成績・オーラスと、会のルール・早見表のページが読む。ほかの会は読まない。
// 置き場と決まりの説明は kai/README.md の「記録ごとに回を分ける会」。点数の計算はここに書かない（トップの prelimStats と settei.js を使う）。直したら、読む8ページ（index・score・kojin・oras と、g/halujan/ の rule・rule4・tensu・tensu4）の ?v= を上げる。
//
// 記録1つ＝受け口の回1つ。記録の名前 k＝「日付-人数・始めた時刻・2字」（例 20261226-41305bk＝2026-12-26 の4人麻雀・13:05）。URL は ?g=halujan&k=<k>、回の名前は <heya>-<k>（24字ちょうど）。
//   名簿 P1〜P4＝メンバー、P5〜P8＝その人の入室と承認（下の「この端末の人と、点数の承認」）、P10〜P98＝点数の設定（settei.js）。P93 が入っていれば、始まっている。受け口の locked に1〜20半荘目が全部入っていれば、完了している。
// 一覧＝<heya>-<年> の回の名簿 P1〜P99 に、k を1つずつ置く（99でいっぱいなら <heya>-<年>-2）。一覧から消した記録は、後ろに「 x」を付ける（点数は残るので、元に戻せる）。「この欄を空にする」は、その行だけを外す。
window.HEYA = (() => {
  const BASE = new URL('.', document.currentScript.src).href, Q = new URLSearchParams(location.search), PATH = location.href.split(/[?#]/)[0].slice(BASE.length);
  const G = (/^g\/([a-z0-9-]{1,20})\//.exec(PATH) || [])[1] || Q.get('g') || '';
  // いまのページ（top・score・oras・kojin・rule・tensu）
  const CUR = (/^(score|oras|kojin)\//.exec(PATH) || /^g\/[^/]+\/(rule|tensu)/.exec(PATH) || [])[1] || 'top';
  const K_RE = /^(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])-([34])([01]\d|2[0-3])([0-5]\d)[a-z0-9]{2}$/;
  const K = K_RE.test(Q.get('k') || '') ? Q.get('k') : '', Y0 = 2026, NAME = 10, SHOW = 10;
  const $ = id => document.getElementById(id);
  const seq = n => Array.from({ length: n }, (_, i) => i);
  const esc = s => String(s).replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  const info = k => { const m = K_RE.exec(k); return { mode: Number(m[4]), date: m[1] + '-' + m[2] + '-' + m[3], md: Number(m[2]) + '月' + Number(m[3]) + '日', w: '日月火水木金土'[new Date(+m[1], m[2] - 1, +m[3]).getDay()], time: m[5] + ':' + m[6] }; };
  const today = () => SETTEI.jst().slice(0, 10), ago = k => Math.round((Date.parse(today()) - Date.parse(info(k).date)) / 864e5);   // 何日前の記録か
  const url = (p, k) => BASE + p + '?g=' + encodeURIComponent(G) + (k ? '&k=' + k : '');
  const okuru = () => url('', K) + '&openExternalBrowser=1';   // 人に渡す URL（QR・「URLを送る」）。LINE で開いても、Safari や Chrome で開く（kai/README.md の「ホーム画面のアプリ」）
  const docUrl = f => BASE + 'g/' + G + '/' + f + (info(K).mode === 3 ? '' : '4') + '.html?k=' + K;   // この記録のルール（rule）・早見表（tensu）
  // ほかのページへ移る。移る間に、違う画面を一瞬出さない（8秒たっても移れなければ、また出す）
  const go = u => { const s = document.body.style; s.visibility = 'hidden'; setTimeout(() => { s.visibility = ''; }, 8000); location.replace(u); };
  let C = null;   // 大会設定（taikai.json のまま）
  let QT = false;   // 記録をやめている間（読み直しの返事で、ほかの画面に変えない）

  // この端末に覚える物。r:<k>＝完了した記録の中身（すぐ出すため）、names＝最近のメンバー、san＝Halu杯に参加した人、reg＝一覧にまだ置けていない記録、me:<k>＝この端末の人
  const mem = (s, p) => ({
    get(k) { try { return JSON.parse(s().getItem(p + k)); } catch (e) { return null; } },
    set(k, v) { try { if (v === null) s().removeItem(p + k); else s().setItem(p + k, JSON.stringify(v)); } catch (e) {} }
  });
  const ls = mem(() => localStorage, 'halukai:heya:'), ss = mem(() => sessionStorage, 'halukai:heya:');

  // ---- 記録の大会設定と、いまどこまで進んでいるか ----
  // 記録に合わせた大会設定（回の名前・人数・日付。3人麻雀は taikai.json の sanma の数字とページ）。点数入力・個人成績・オーラスは、k がなければトップへ移って null
  function conf(c, k) {
    C = c; k = k || K;
    if (!k) { go(url('')); return null; }
    const i = info(k), t = c.title + ' ' + (i.date === today() ? '本日' : i.md) + 'の結果';
    if (k === K && CUR !== 'top') nav(!!ls.get('r:' + K));
    if (k === K && CUR === 'score') udScore();
    return Object.assign({}, c, i.mode === 3 ? c.sanma : {}, { kai: c.heya + '-' + k, mode: i.mode, players: i.mode, date: i.date, locked: [], kekka: t });
  }
  // 会のルールと早見表のページが、大会設定を読んだら呼ぶ。記録の大会設定を返す（記録のない URL なら、その人数のはじめの設定）。人数の違う記録なら、合うページへ移って null
  function doc(c, mode) {
    C = c;
    if (!K) { nav(false); return Object.assign({}, c, mode === 3 ? c.sanma : {}, { mode, players: mode }); }
    if (info(K).mode !== mode) { go(docUrl(CUR)); return null; }
    return conf(c);
  }
  const ps = m => seq(m).map(i => 'P' + (i + 1));
  const names = (d, m) => ps(m).map(p => (d.roster || {})[p] || '').filter(Boolean);
  // nai＝名前がない（やめた・URL が違う）、mae＝ルールを決める前、naka＝点数を入れている、owari＝完了した（受け口の locked だけで見る。result が入れる c.locked は見ない）
  const state = (c, d) => !(d.roster || {}).P1 ? 'nai' : SETTEI.closed({ prelim: c.prelim }, d) && SETTEI.done(d).length ? 'owari' : SETTEI.begun(d) ? 'naka' : 'mae';
  const keep = (k, c, d) => ls.set('r:' + k, state(c, d) === 'owari' ? d : null);

  // ---- 読み直し ----
  // 画面に出ている間は、自動で読み直す（主催 2026-12-27「必要になったら応援を受け取るので ハル雀については自動更新機能を付与」。同じ日の朝に、節約のために一度止めた）。間隔は下の jido。
  // ほかに読むのは、ページを開いたとき・ほかの画面から戻ったとき（前に読んでから10秒たっていれば）・「最新に更新」を押したときと、書く前。画面が古いまま押されることがあるので、書く前には必ず読み直して確かめる。
  // RF＝いまの画面の読み直し方（null＝読み直さない画面。正式な記録など）、RP＝読んでいる間、RM＝人が押して読んでいる間（自動のときは、「読み込み中…」も、読めなかった知らせも出さない）、
  // RT＝最後に読んだ時刻（ミリ秒）、AT＝その時刻（画面に出す）、MISS＝最後は読めなかった、RN＝読めた回数、SIG＝読んだ中身、TU＝最後に触ったか、中身が変わった時刻
  let RF = null, RP = null, RM = false, RT = 0, AT = '', MISS = false, RN = 0, SIG = '', TU = Date.now();
  const SEEN = new WeakSet();
  const udB = '<button type="button" class="hy-b hy-ud">最新に更新<small></small></button>', udM = '<p class="hy-udm" role="status"></p>';
  function udPut() {
    document.querySelectorAll('.hy-ud').forEach(b => { b.disabled = RM; b.querySelector('small').textContent = RM ? '読み込み中…' : AT && AT + ' 現在'; });
    document.querySelectorAll('.hy-udm').forEach(m => { m.textContent = MISS ? '読み込めませんでした（通信）。少し待ってから、「最新に更新」を押してください。' : ''; });
  }
  // 受け口の中身を読めた（書いた後の返事も同じ）。同じ中身を出し直しただけなら、時刻は変えない
  function seen(d) { if (!d || SEEN.has(d)) return; SEEN.add(d); RN++; RT = Date.now(); AT = SETTEI.jst().slice(11); MISS = false; const s = JSON.stringify(d); if (s !== SIG) { SIG = s; TU = RT; } udPut(); }
  function miss() { if (RP && !RM) return; MISS = true; udPut(); }
  // auto＝自動の読み直し
  function yomu(auto) {
    if (!RF) return Promise.resolve();
    if (!auto) RM = true;
    if (!RP) RP = (async () => { const n = RN; RT = Date.now(); if (RM) MISS = false; try { await RF(); } catch (e) {} RP = null; if (RM && RN === n) MISS = true; RM = false; udPut(); })();
    udPut();
    return RP;
  }
  // 受け口を読んで、f に渡す。読んでいる間にこの端末から書いたときは、書いた後の返事の方が新しいので渡さない。
  // 読んでいる間にボタンが押されたとき（承認など。押した処理が、自分で読み直して知らせる）と、打つ画面へ移ったときも、渡さない（途中で画面が変わらないように）。待つ画面の「点数の画面へ進む」だけは、この返事を待っている
  async function get1(c, f) {
    const q = SQ, d = await SETTEI.get(c);
    if (d && (W || q !== SQ || (osite() && !(RM && VIEW === 'wait')) || (!RM && utsu()))) RN++; else if (d) f(d);
  }
  const modoru = () => { if (document.hidden) return; TU = Date.now(); if (TU - RT >= 10000) yomu(); };
  document.addEventListener('visibilitychange', modoru);
  addEventListener('pageshow', e => { if (e.persisted) modoru(); });   // ブラウザの「戻る」で戻ったとき
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.hy-ud')) yomu(); });
  // 自動の読み直し。受け口の読み書きは1日の回数に上限がある（gas/README.md）ので、間を空ける: 点数入力は30秒ごと。待つ画面と承認は、開いてから10分は5秒ごと、後は30秒ごと。
  // 3時間、だれも触らず中身も変わらなければ止める（出したままの端末が、1日じゅう読み続けないように。触れば、また読む）。打っている画面（ルールを決める・名前を直す）と、押したボタンの処理の間は読まない
  const T0 = Date.now(), utsu = () => VIEW === 'rule' || VIEW === 'names', osite = () => !!document.querySelector('.hy-go:disabled,.hy-b:disabled:not(.hy-ud),.hy-who button:disabled') || (CUR === 'score' && LOADED && $('qsend').disabled);
  function jido() {
    const t = Date.now(), ma = CUR === 'score' || t - T0 >= 600e3 ? 30000 : 5000;
    if (RF && !RP && !document.hidden && !utsu() && t - RT >= ma && t - TU < 108e5 && !osite()) yomu(true);
  }
  setInterval(jido, 1000);
  ['pointerdown', 'keydown'].forEach(n => document.addEventListener(n, () => { TU = Date.now(); }, { passive: true }));
  // 点数入力の2つの見出し（点数の報告・集計）の右に置く。ページに元からあるボタンと時刻は隠す
  function udScore() {
    if (RF) return;
    RF = () => load();
    ['h2entry', 'h2sum'].forEach(id => { const h = $(id), w = document.createElement('div'); w.className = 'hy-hr'; h.before(w); w.innerHTML = udB; w.prepend(h); w.insertAdjacentHTML('afterend', udM); });
    $('reload').closest('.tools').style.display = 'none';
    udPut();
  }
  // 書く前に読み直したら、ほかの端末で、もう完了していたか、やめていたとき。知らせて、その画面へ移って true。t＝この端末では、しなかった事
  function sumi(c, d, t) {
    const st = state(c, d);
    if (st !== 'owari' && st !== 'nai') return false;
    alert('この記録は、ほかの端末で、もう' + (st === 'owari' ? '完了しています' : 'やめています') + '。\n' + t);
    go(url('', K));
    return true;
  }

  // ---- この端末の人と、点数の承認 ----
  // 受け口の名簿の P5〜P8 に、P1〜P4 の人の分を1つずつ置く（1人1つなので、同時に押しても、ほかの人の分を消さない）。「1」＝入室した、「1,<目印>,<月日時分>」＝その目印の中身を承認した。
  // 目印は、名前・点数の設定・全部の半荘の点棒から作る（変えた時刻は入れない）。承認した後に1つでも変わると目印が変わり、前の承認は数えない。tools/kekka.py の heya_mark と同じ（どちらかを直したら、もう片方も直す）
  const seat = p => 'P' + (Number(p.slice(1)) + 4), OK_RE = /^1,([0-9a-z]{7}),(\d{8})$/;
  function mark(d, m) {
    const R = d.roster || {}, set = Object.keys(R).filter(k => /^P(?!92|93|99)[1-9]\d$/.test(k)).sort().map(k => k + ' ' + R[k]);
    const t = ps(m).map(p => R[p] || '').concat(set, SETTEI.done(d).flatMap(r => Object.keys(d.rounds[r]).sort().map(n => [r, n, d.rounds[r][n].p, d.rounds[r][n].raw].join(' ')))).join('\n');
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36).padStart(7, '0');
  }
  // いまの中身を承認した人と、その時刻（月日時分）。{ P1: '12261835' }
  const oks = (d, m) => { const x = mark(d, m), o = {}; ps(m).forEach(p => { const a = OK_RE.exec((d.roster || {})[seat(p)] || ''); if (a && a[1] === x) o[p] = a[2]; }); return o; };
  const yet = (d, m) => { const o = oks(d, m); return ps(m).filter(p => !o[p]); };   // まだ承認していない人
  const sei = (c, d) => state(c, d) === 'owari' && !yet(d, c.mode).length;   // 正式な記録＝完了していて、全員が承認した
  const nmOf = (d, p) => (d.roster || {})[p] || p;

  // この端末の人（記録ごとに覚える）。'P2' など。'P0'＝見るだけの人、''＝まだ聞いていない。k＝ほかの記録のとき（トップの一覧）。
  // 名前も一緒に覚え、記録の名前が直されたら合わせる（番号が入れ替わっていれば、その名前の番号へ付いていく。名前だけ変わっていれば、同じ番号のまま）
  let ME = null, OLD = null;   // ME＝端末に覚えられないときも、このページの間は使う。OLD＝選び直す前の人の印（q＝番号、v＝この端末でした承認）
  const meGet = () => ME || ls.get('me:' + K), meSet = x => { ME = x; ls.set('me:' + K, x); };
  function mine(d, m, k) {
    const x = k ? ls.get('me:' + k) : meGet(), R = (d && d.roster) || {};
    if (!x || x.p === 'P0') return x ? 'P0' : '';
    const q = ps(m).find(p => R[p] === x.n) || x.p;
    if (!R[q]) return '';
    if (!k && (q !== x.p || R[q] !== x.n)) meSet({ p: q, n: R[q] });
    return q;
  }
  // 点数入力の「写真で入れる」（score/shashin.js）に渡す、この端末の人。'P1'〜'P4'。まだ聞いていない・見るだけの人なら ''
  const me = d => mine(d, info(K).mode).replace('P0', '');
  // この端末の人を決める・選び直す
  function meNew(d, m, p) {
    const was = mine(d, m);
    if (p === was) return;
    if (was && was !== 'P0') OLD = { q: seat(was), v: meGet().v };
    meSet({ p, n: p === 'P0' ? '' : nmOf(d, p) });
  }
  // 名簿へ書く。書けたら受け口の中身、だめなら null。W・SQ＝読み直し（get1）が、書く前の古い返事で画面を戻さないための印
  let W = 0, SQ = 0;
  async function put(c, names) { W++; const j = await SETTEI.post(c, { action: 'roster', names }); W--; SQ++; return good(j) ? j.data : null; }
  // 入室したことを、受け口に残す（まだなら）。画面は待たせない。書けなければ、次に読んだときにやり直す。書けたら受け口の中身（呼んだ所で、その中身に出し直す）。
  // 選び直したときは、前の人の分（入室と、この端末でした承認）を外す。本人も入っていれば、その人の端末が付け直す
  let HI = false;
  async function hi(c, d) {
    const R = d.roster || {}, p = mine(d, c.mode), o = OLD, w = {};
    if (o && R[o.q] && (R[o.q] === '1' || R[o.q] === o.v)) w[o.q] = '';
    if (p && p !== 'P0' && !R[seat(p)] && state(c, d) !== 'owari') w[seat(p)] = '1';
    if (HI || !Object.keys(w).length) return null;
    HI = true;
    const x = await put(c, w);
    HI = false;
    if (x && OLD === o) OLD = null;
    return x;
  }
  // 名前のボタンを el に出す（入室のとき・選び直すとき）。押したら受け口を読み直し、もう入っている人の名前なら、本人かを確かめる。決まったら、読み直した中身で done を呼ぶ（同じ名前なら null）。lab＝名前の右に出す字
  function whoPut(el, c, d, done, lab) {
    const m = c.mode, on = mine(d, m), R = d.roster || {};
    const h = '<div class="hy-who">' + ps(m).map(p => '<button type="button" data-p="' + p + '" aria-pressed="' + (p === on) + '"><span>' + esc(nmOf(d, p)) + '</span><small>' + (p === on ? 'あなた' : lab ? lab(d, p) : R[seat(p)] ? '入室済み' : '') + '</small></button>').join('') + '</div><p class="hy-msg" role="status"></p>';
    if (el.dataset.v === h) return;
    el.dataset.v = h; el.innerHTML = h;
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
      const p = b.dataset.p;
      if (p === mine(d, m)) { done(null); return; }
      busy(el, true); say(el, '確かめています…', true);
      const x = await SETTEI.get(c), n = nmOf(x || d, p) + 'さん';
      busy(el, false); say(el, x ? '' : NG, false);
      if (!x) return;
      if ((x.roster || {})[seat(p)] && !confirm(n + 'は、もう入室しています。\n' + n + '本人ですか？')) { whoPut(el, c, x, done, lab); return; }
      meNew(x, m, p); done(x);
    }));
  }
  // 名前と入室の印だけを出し直す（el＝トップのページか、点数入力のページの欄。QR は作り直さない）
  function memPut(el, c, d) {
    const m = c.mode, on = mine(d, m), inn = p => p === on || !!(d.roster || {})[seat(p)];
    const put1 = (s, h) => { const e = el.querySelector(s); if (e && e.dataset.v !== h) { e.dataset.v = h; e.innerHTML = h; } };
    put1('.hy-cnt', '<wbr>（入室 ' + ps(m).filter(inn).length + '／' + m + '人）');
    put1('.hy-mem', ps(m).map(p => '<li><span>' + esc(nmOf(d, p)) + (p === on ? '<small>（あなた）</small>' : '') + '</span><small>' + (inn(p) ? '✓ 入室' : 'まだ') + '</small></li>').join(''));
  }
  // 受け口を読むたびに、トップの外のページが呼ぶ。記録のページへ移るときは true（始まっていない・やめた・点数入力を見ている間に完了した）
  function leave(c, d) {
    if (QT) return true;
    const st = state(c, d);
    seen(d); keep(K, c, d);
    if (CUR === 'score' && EDITING && !untouched() && sumi(c, d, 'いま入れた点数は、送っていません。')) return true;   // 点数を打っている途中に、読み直した
    if (st === 'nai' || st === 'mae' || (st === 'owari' && CUR === 'score')) { go(url('', K)); return true; }
    nav(st === 'owari');
    return false;
  }
  const bare = () => document.documentElement.classList.remove('mada');   // 設定を読むまで隠していた見出しと切り替えボタンを出す
  // 切り替えボタン（上と下）を、この記録の物に作り直す。end＝完了した記録
  function nav(end) {
    const a = [['top', 'トップ', url('')]].concat(!K ? [] : end ? [['end', '結果', url('', K)], ['kojin', '個人成績', url('kojin/', K)]]
      : [['score', '点数入力', url('score/', K)], ['rule', 'ルール', docUrl('rule')], ['tensu', '早見表', docUrl('tensu')], ['oras', 'オーラス', url('oras/', K)], ['kojin', '個人成績', url('kojin/', K)]]);
    const cur = CUR === 'top' ? 'end' : CUR, h = a.map(([n, t, u]) => '<a class="hy" href="' + esc(u) + '"' + (n === cur ? ' aria-current="page"' : '') + '>' + t + '</a>').join('');
    document.querySelectorAll('.pnav').forEach(n => { n.style.display = ''; if (n.innerHTML !== h) n.innerHTML = h; });
    // ルールと早見表の本文の中のリンクにも、この記録を付ける
    if (K) document.querySelectorAll('a.hy-score').forEach(x => { x.href = url('score/', K); });
    if (K) document.querySelectorAll('#content a[href^="rule"],#content a[href^="tensu"]').forEach(x => { x.setAttribute('href', x.getAttribute('href').replace(/\.html(\?[^#]*)?/, '.html?k=' + K)); });
    bare();
  }

  // ---- 受け口の一覧 ----
  const NG = '保存先とつながりませんでした（通信）。少し待ってから、もう一度押してください。';
  const good = j => !!(j && j.ok && j.data);
  const ixKai = (y, n) => ({ api: C.api, kai: C.heya + '-' + y + (n > 1 ? '-' + n : '') });
  async function ixRead(y) {
    const out = [];
    for (let n = 1; ; n++) {
      const c = ixKai(y, n), d = await SETTEI.get(c);
      if (!d) return null;
      out.push({ c, R: d.roster || {} });
      if (Object.keys(d.roster || {}).length < 99) return out;
    }
  }
  // 記録 k を、一覧に置く（val＝k）・消した印を付ける（k + ' x'）・外す（''）。もうその形なら何もしない
  async function ixPut(k, val) {
    const pg = await ixRead(k.slice(0, 4));
    if (!pg) return false;
    for (const p of pg) {
      const at = Object.keys(p.R).find(q => p.R[q].split(' ')[0] === k);
      if (at) return p.R[at] === val || good(await SETTEI.post(p.c, { action: 'roster', names: { [at]: val } }));
    }
    if (!val) return true;
    // 空いている番号から、くじ引きで選ぶ（同じときに2台が作っても、ぶつかりにくい）
    const p = pg[pg.length - 1], free = seq(99).map(i => 'P' + (i + 1)).filter(q => !p.R[q]);
    return good(await SETTEI.post(p.c, { action: 'roster', names: { [free[Math.floor(Math.random() * free.length)]]: val } }));
  }
  // 「一覧から消した記録」を空にする（一覧の行を外すだけで、記録の名前と点数は受け口に残る）。ks＝その欄に出ている記録。
  // 押したときに読み直し、いまも消した印がある記録の行だけを外す。残す記録と、ほかの端末で元に戻した記録の行には触れない
  async function ixClear(ks) {
    const pg = await Promise.all([...new Set(ks.map(k => k.slice(0, 4)))].map(ixRead));
    if (pg.includes(null)) return false;
    const all = pg.flat(), gone = ks.filter(k => all.some(p => Object.values(p.R).includes(k + ' x')));
    for (const p of all) {
      const at = Object.keys(p.R).filter(q => gone.includes(p.R[q].split(' ')[0]));
      if (at.length && !good(await SETTEI.post(p.c, { action: 'roster', names: Object.fromEntries(at.map(q => [q, ''])) }))) return false;
    }
    return true;
  }

  // この端末で作った記録を、一覧に置く。作るときは待たせず、次の画面が出てから置く。置けなければ、この端末で次に開いたときにやり直す
  async function reg() { const k = ls.get('reg'); if (typeof k === 'string' && K_RE.test(k) && await ixPut(k, k)) ls.set('reg', null); }

  // ---- 部品（名前の欄・QR・URL を送る） ----
  const PARTS = {};
  // 読めなければ1.5秒待って、3回まで試す（ページの needPart と同じ）
  const need = (src, name) => PARTS[name] || (PARTS[name] = new Promise(ok => {
    const go = n => { const s = document.createElement('script'); s.src = BASE + src; s.onload = () => ok(!!window[name]); s.onerror = () => { s.remove(); if (n < 3) setTimeout(go, 1500, n + 1); else { delete PARTS[name]; ok(false); } }; document.head.appendChild(s); };
    go(1);
  }));
  const say = (el, t, ok) => { const m = el.querySelector('.hy-msg'); if (m) { m.textContent = t; m.className = 'hy-msg ' + (ok ? 'ok' : 'ng'); } };
  const busy = (el, on) => el.querySelectorAll('button').forEach(b => { b.disabled = on; });
  const nmIn = v => '<div class="hy-nm">' + v.map((x, i) => '<label><span>' + (i + 1) + '</span><input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" aria-label="' + (i + 1) + '人目の名前" value="' + esc(x) + '"></label>').join('') + '</div>';
  const nmEls = el => [...el.querySelectorAll('.hy-nm input')].filter(i => !i.closest('label').hidden);
  // Enter は次の欄へ（確定のボタンは押さない＝漢字の変換の Enter で、打ちかけのまま始めない）
  const nmKeys = el => el.querySelectorAll('.hy-nm input').forEach(i => i.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    const a = nmEls(el), n = a[a.indexOf(i) + 1];
    if (n) n.focus(); else i.blur();
  }));
  // 欄の名前。おかしければ知らせを出して null
  function nmRead(el) {
    const a = nmEls(el), v = a.map(i => i.value.normalize('NFC').replace(/\s+/g, ' ').trim());
    const bad = (i, t) => { if (i < 0) return false; say(el, t, false); a[i].focus(); return true; };
    if (bad(v.findIndex(x => !x), a.length + '人の名前を入れてください。') || bad(v.findIndex(x => [...x].length > NAME), '名前は' + NAME + '字までです。') || bad(v.findIndex(x => /[<>\u0000-\u001f]/.test(x)), '名前に「<」と「>」は使えません。')
      || bad(v.findIndex((x, i) => v.indexOf(x) < i), '同じ名前が2つあります。区別できる名前にしてください。')) return null;
    return v;
  }
  const nmPut = v => Object.fromEntries(v.map((x, i) => ['P' + (i + 1), x]));
  // 最近のメンバー（この端末に覚える。新しい記録の人が前）
  const pastAdd = v => { const a = [...new Set(v.concat(ls.get('names') || []))].slice(0, 12); ls.set('names', a); return a; };

  const qrHtml = '<div class="hy-code" aria-live="polite"></div><button type="button" class="hy-b hy-send">URLを送る</button><p class="hy-note hy-sent" role="status"></p>';
  // QR と、URL を送るボタン。el の中の .hy-code と .hy-send に入れる
  async function qrPut(el) {
    const u = okuru(), i = info(K);
    el.querySelector('.hy-send').addEventListener('click', async () => { el.querySelector('.hy-sent').textContent = await share(C.title + ' ' + i.mode + '人麻雀の記録', C.title + '（' + i.md + ' ' + i.mode + '人麻雀）の記録に入るURLです。', u); });
    const ok = await need('qr.js?v=1', 'QR');
    el.querySelector('.hy-code').innerHTML = ok ? QR.svg(u, 'この記録に入るQRコード') : '<p class="hy-note">QRを出せませんでした（通信）。下のボタンで、URLを送れます。</p>';
  }
  // スマホの「共有」を出す。出せなければ写す
  async function share(title, text, u) {
    if (navigator.share) { try { await navigator.share({ title, text, url: u }); return ''; } catch (e) { if (e && e.name === 'AbortError') return ''; } }
    try { await navigator.clipboard.writeText(text + '\n' + u); return '✓ 写しました。LINEなどに貼り付けて送れます。'; } catch (e) { prompt('このURLを送ってください', u); return ''; }
  }

  // ---- トップのページ ----
  // k がなければ Halu雀のトップ、あれば記録のページ。完了した記録のときだけ、大会設定を返す（後は index.html が結果を出す）
  let BOX = null, VIEW = '', LAST = null;
  const box = () => { if (!BOX) { BOX = document.createElement('div'); BOX.id = 'heya'; $('setup').after(BOX); } return BOX; };
  function head(sub) { document.title = C.title; ttlWords($('ttl'), C.title); $('sub').textContent = sub; if (!K || VIEW) document.querySelectorAll('.pnav').forEach(n => { n.style.display = 'none'; }); bare(); }
  async function top(c) {
    C = c; applyTheme(c); saveShell(c);
    if (!K) { head(''); home(); return null; }
    reg();
    const rc = conf(c), m = ls.get('r:' + K);
    if (m && state(rc, m) === 'owari') return result(rc, m);
    if (!VIEW) { VIEW = 'yomi'; head('読み込み中…'); }
    // 作ったばかりの記録は、作ったときの返事をそのまま使う（待たせない）
    const n = ss.get('new'); ss.set('new', null);
    return enter(rc, n && n.k === K ? n.d : await SETTEI.get(rc));
  }
  function result(rc, d) {
    if (BOX) { BOX.remove(); BOX = null; }
    VIEW = ''; ls.set('r:' + K, d); nav(true);
    try { localStorage.setItem('halukai:final:' + G, JSON.stringify({ kai: rc.kai, data: d })); } catch (e) {}   // index.html の readFinal が読む
    return Object.assign(rc, { locked: seq(rc.prelim).map(i => String(i + 1)) });
  }
  // 読めた記録を、進み具合に合わせて出す。late＝ページの読み込みが済んだ後（結果は、開き直して出す）
  function enter(rc, d, late) {
    if (QT) return null;
    const st = d ? state(rc, d) : 'ng';
    seen(d);
    if (st === 'owari') { if (late || (VIEW && VIEW !== 'yomi')) { go(url('', K)); return null; } return result(rc, d); }
    if (st === 'mae' || st === 'naka') {
      const p = mine(d, rc.mode), first = VIEW === 'yomi' || VIEW === 'ng';
      LAST = d; RF = () => get1(rc, x => enter(rc, x, true));
      if (st === 'naka' && p && VIEW !== 'who') { go(url('score/', K)); return null; }   // どなたかを聞いている間は、点数入力へ移らない
      if (first) view(rc, !p ? 'who' : location.hash === '#qr' ? 'qr' : 'wait'); else memTop(rc);
      return null;
    }
    VIEW = st; head(''); RF = st === 'ng' ? () => get1(rc, x => enter(rc, x, true)) : null;
    box().innerHTML = '<div class="hy-box"><p class="hy-p">' + (st === 'ng' ? '記録を読めませんでした（通信）。' : 'この記録は見つかりません。やめた記録か、URLが違います。') + '</p>' + (st === 'ng' ? '<button type="button" class="hy-go">もう一度読む</button>' : '') + '<a class="hy-b" href="' + esc(url('')) + '">' + esc(C.title) + 'のトップへ</a></div>';
    if (st === 'ng') BOX.querySelector('.hy-go').addEventListener('click', () => { VIEW = 'yomi'; box().innerHTML = ''; $('sub').textContent = '読み込み中…'; SETTEI.get(rc).then(x => enter(rc, x, true)); });
    return null;
  }
  const reT = p => p && p !== 'P0' ? '自分を<wbr>選び直す' : '自分の名前を<wbr>選ぶ';
  const seeB = '<button type="button" class="hy-b hy-see">メンバーではない<wbr>（見るだけ）</button>';
  // 点数を入れる前の画面。who＝どなたかを聞く、qr＝作った端末、wait＝QRで入った端末、rule＝ルールを決める、names＝名前を直す
  let HOME1 = '';   // who・rule・names から戻る先
  function view(rc, v) {
    const m = rc.mode, el = box(), mem1 = '<ul class="hy-mem"></ul>', re = '<button type="button" class="hy-b hy-re">' + reT(mine(LAST, m)) + '</button>';
    VIEW = v; if (v === 'qr' || v === 'wait') HOME1 = v;
    head(info(K).md + '（' + info(K).w + '） ' + m + '人麻雀');
    const on = (s, f) => el.querySelector(s).addEventListener('click', f), back = '<button type="button" class="hy-b hy-back">もどる</button>';
    if (v === 'who') {
      const q = mine(LAST, m);   // あれば、選び直すとき
      el.innerHTML = '<h2>あなたは、<wbr>どなたですか？</h2><div class="hy-box"><p class="hy-p">自分の名前を押してください。最後に、この名前で点数を承認します。</p><div class="hy-whs"></div></div>' + seeB + (q ? back : '')
        + '<p class="hy-note">自分の名前がないときは、記録を作った人に、名前を直してもらってください。</p>';
      on('.hy-see', () => { meNew(LAST, m, 'P0'); after(rc); });
      if (q) on('.hy-back', () => after(rc));
    } else if (v === 'qr') {
      el.innerHTML = '<h2>ほかの' + (m - 1) + '人に、QRを見せる</h2><div class="hy-box"><p class="hy-p">スマホのカメラで読むと、この記録に入れます。</p>' + qrHtml + '</div>'
        + '<button type="button" class="hy-go">ルールの設定へ<wbr>進む</button><div class="hy-hr"><h2>メンバー<span class="hy-cnt"></span></h2>' + udB + '</div>' + udM + '<div class="hy-box">' + mem1 + '<div class="hy-2"><button type="button" class="hy-b hy-ed">名前を直す</button>' + re + '</div><button type="button" class="hy-b hy-quit">この記録をやめる</button><p class="hy-msg" role="status"></p></div>';
      qrPut(el); awake();
      on('.hy-go', () => view(rc, 'rule')); on('.hy-ed', () => view(rc, 'names')); on('.hy-quit', () => quit(rc, el)); on('.hy-re', () => view(rc, 'who'));
    } else if (v === 'wait') {
      el.innerHTML = '<h2>この記録に入りました<span class="hy-cnt"></span></h2><div class="hy-box">' + mem1 + re + '<p class="hy-p hy-w">ルールが決まると、点数の画面に変わります。変わらないときは、下のボタンを押してください。</p><button type="button" class="hy-go">点数の画面へ<wbr>進む</button><p class="hy-msg" role="status"></p><button type="button" class="hy-b hy-go2">この端末で<wbr>ルールを決める</button></div>'
        + '<details class="hy-d"><summary>ほかの人を入れる（QR）</summary><div>' + qrHtml + '</div></details>';
      on('.hy-go2', () => view(rc, 'rule')); on('.hy-re', () => view(rc, 'who'));
      on('.hy-go', async () => {
        busy(el, true); say(el, '確かめています…', true);
        await yomu();
        busy(el, false); say(el, MISS ? NG : state(rc, LAST) === 'mae' ? 'まだ、ルールが決まっていません（' + AT + ' 現在）。決まると、この画面が変わります。' : '', false);
      });
      el.querySelector('details').addEventListener('toggle', e => qrPut(e.target), { once: true });
    } else if (v === 'rule') {
      el.innerHTML = '<section id="settei" aria-labelledby="settei-h"></section>' + back;
      SETTEI.box($('settei'), rc, () => {}, { d: LAST, done: (d, saki) => { if (saki && state(rc, d) === 'naka') alert('ほかの端末で、先にルールが決まっていました。\nそのルールで始めます。'); VIEW = 'yomi'; enter(rc, d, true); } });
      on('.hy-back', () => view(rc, HOME1));
    } else {
      el.innerHTML = '<h2>名前を直す</h2><div class="hy-box">' + nmIn(names(LAST, m)) + '<p class="hy-msg" role="alert"></p><button type="button" class="hy-go">この名前にする</button>' + back + '</div>';
      nmKeys(el); el.dataset.n = names(LAST, m).join('\n');
      on('.hy-go', async () => { const d = await rename(rc, el); if (d) { LAST = d; after(rc); } });
      on('.hy-back', () => view(rc, HOME1));
    }
    memTop(rc);
    scrollTo(0, 0);
  }
  // どなたかが決まった後と、名前を直した後の画面。ルールが決まっていれば点数入力へ（入室の印は、点数入力のページが付ける）
  function after(rc) {
    if (state(rc, LAST) === 'mae') view(rc, HOME1 || (location.hash === '#qr' ? 'qr' : 'wait')); else { VIEW = 'sumi'; enter(rc, LAST, true); }
  }
  // 名前と入室の印を出し直す。この端末の人の入室の印がまだなら、付ける
  function memTop(rc) {
    const w = BOX.querySelector('.hy-whs'), d = LAST;
    if (w) whoPut(w, rc, d, x => { if (x) { seen(x); LAST = x; } after(rc); });
    memPut(BOX, rc, d); udPut();
    hi(rc, d).then(x => { if (x) enter(rc, x, true); });
  }
  // 欄の名前を受け口へ書く（el.dataset.n＝欄を出したときの名前）。書けたら受け口の中身、だめなら null（知らせは出してある）。
  // 名前を替えた人の入室の印は外す（同じ人の字を直しただけなら、その人の端末が、次に読んだときに付け直す）
  async function rename(rc, el) {
    const v = nmRead(el), nl = d => names(d, rc.mode).join('\n');
    if (!v) return null;
    busy(el, true); say(el, '保存しています…', true);
    const d = await SETTEI.get(rc);
    if (d && sumi(rc, d, '名前は、直していません。')) return null;
    if (d && nl(d) !== el.dataset.n) {   // 欄を出した後に、ほかの端末で直されていた
      el.dataset.n = nl(d); nmEls(el).forEach((i, n) => { i.value = names(d, rc.mode)[n] || ''; });
      busy(el, false); say(el, 'ほかの端末で、名前が直されていました。いまの名前に出し直したので、確かめてください。', false);
      return null;
    }
    const w = nmPut(v); if (d) Object.keys(w).forEach(p => { if (w[p] !== d.roster[p] && d.roster[seat(p)]) w[seat(p)] = ''; });
    const x = d && await put(rc, w);
    busy(el, false);
    if (!x) { say(el, NG, false); return null; }
    pastAdd(v); say(el, '', true); el.dataset.n = nl(x);
    return x;
  }
  // QRを読んでもらう間は、画面を消さない（できる端末だけ。10分まで）
  async function awake() {
    try { const w = await navigator.wakeLock.request('screen'); setTimeout(() => w.release().catch(() => {}), 600e3); } catch (e) {}
  }
  // 点数が1つもない記録をやめる（名前・設定と、一覧の名前を消す）。QRの画面と、点数入力の画面から。
  // 押したときに読み直し、ほかの端末で点数が入っていたら、やめない
  async function quit(rc, el) {
    const s = CUR === 'score';
    if (!confirm('この記録をやめて、トップに戻ります。' + (s ? '\nほかの人も、この記録を使えなくなります。\n' + (EDITING && !untouched() ? '【注意】まだ送っていない点数があります。\n' : '') : '') + 'よいですか？')) return;
    busy(el, true); say(el, 'やめています…', true);
    const d = await SETTEI.get(rc);
    if (d && state(rc, d) === 'owari' && sumi(rc, d, 'やめていません。')) return;
    if (d && (SETTEI.done(d).length || (!s && state(rc, d) === 'naka'))) {
      busy(el, false); say(el, '', true);
      if (!s) { alert('ほかの端末で、もう始まっています。\nやめていません。'); enter(rc, d, true); }
      else { render(d); if (END && !END.hidden) { say(END, 'ほかの端末で点数が入ったので、やめませんでした。', false); END.scrollIntoView({ block: 'center' }); } }
      return;
    }
    QT = true;
    const j = d && await SETTEI.post(rc, { action: 'roster', names: Object.fromEntries(ps(rc.mode).concat(Object.keys(d.roster || {})).map(p => [p, ''])) });
    if (!good(j)) { QT = false; busy(el, false); say(el, NG, false); return; }
    ls.set('reg', null); ls.set('me:' + K, null); await ixPut(K, '');   // 一覧に残っても、名前のない記録は出さない
    go(url(''));
  }

  // ---- Halu雀のトップ（今日のメンバー・続いている記録・これまでの記録） ----
  let LIST = null, GONE = [], MAX = SHOW, NK = '', LD = false, WR = 0;   // LIST＝記録の名前（新しい順）、GONE＝一覧から消した記録、NK＝作っている記録、DS＝読んだ中身（null＝読めない）、WR＝この画面で一覧を書き換えた回数
  const DS = {};
  function home() {
    if (!BOX) {
      const el = box(), first = !(ls.get('names') || []).length;   // はじめて使う端末＝最近のメンバーが、まだいない
      el.innerHTML = '<div id="hy-now"></div><h2>今日のメンバー</h2><form class="hy-box" id="hy-new" novalidate><div class="hy-seg" role="radiogroup" aria-label="人数">'
        + [4, 3].map(m => '<label><input type="radio" name="hy-m" value="' + m + '"' + (m === 4 ? ' checked' : '') + '>' + m + '人麻雀</label>').join('') + '</div><p class="hy-note">名前を打つか、下の名前を押してください。</p>' + nmIn(['', '', '', ''])
        + '<div id="hy-past"></div>' + (C.sanka ? '<details class="hy-d" id="hy-san"' + (first ? ' open' : '') + '><summary></summary><div></div></details>' : '')
        + '<div class="hy-fix"><p class="hy-msg" role="alert"></p><button type="button" class="hy-go">このメンバーで<wbr>確定する</button></div><p class="hy-note">1人が確定します。ほかの人は、次に出るQRで入ります。</p></form><div id="hy-mada"></div><h2>これまでの記録</h2><div id="hy-list"></div>';
      const f = $('hy-new');
      nmKeys(f);
      // 使い方のページへの入口（大会設定の manual。ロゴの右）
      if (C.manual) { const h = $('sub').parentNode; h.classList.add('hy-hd'); $('sub').insertAdjacentHTML('beforebegin', '<a class="hy-man" href="' + esc(BASE + 'g/' + G + '/' + C.manual) + '"><span aria-hidden="true">？</span>使い方</a>'); }
      f.addEventListener('click', e => { const b = e.target.closest('.hy-chips button'); if (b) pick(b.textContent); });
      f.addEventListener('submit', e => e.preventDefault());
      f.addEventListener('input', () => { say(f, '', true); marks(); });
      f.addEventListener('change', e => { if (e.target.name === 'hy-m') { f.querySelectorAll('.hy-nm label')[3].hidden = mode() === 3; say(f, '', true); marks(); } });
      f.querySelector('.hy-go').addEventListener('click', create);
      past(); san();
      // はじめて使う端末では、2つの欄を同時に出す（押そうとしたときに、名前のボタンが動かないように）
      Promise.all([first ? seed() : null, sanRead()]).then(() => { past(); san(); });
      // 記録を作った後にブラウザの「戻る」で戻ったら、はじめから出し直す（作った記録に、もう一度書かない）
      addEventListener('pageshow', e => { if (e.persisted && NK) location.reload(); });
    }
    list();
  }
  const mode = () => Number($('hy-new').querySelector('input[name=hy-m]:checked').value);
  // ---- 名前のボタン（最近のメンバー・Halu杯に参加した人）。押すと空いている欄に入り、もう一度押すと外れる ----
  function pick(x) {
    const f = $('hy-new'), es = nmEls(f), at = es.find(i => i.value.trim() === x), free = es.find(i => !i.value.trim());
    if (at) at.value = ''; else if (free) free.value = x; else { say(f, es.length + '人とも入っています。替えるときは、先に1人を外してください。', false); return; }
    say(f, '', true); marks();
  }
  const marks = () => { const v = nmEls($('hy-new')).map(i => i.value.trim()); $('hy-new').querySelectorAll('.hy-chips button').forEach(b => b.setAttribute('aria-pressed', v.includes(b.textContent) ? 'true' : 'false')); };
  const chips = a => '<div class="hy-chips">' + a.map(x => '<button type="button">' + esc(x) + '</button>').join('') + '</div>';
  // ボタンを出し直す。選んでいる途中（欄に名前がある間）は、並びを変えない
  function chipsPut(el, h) {
    if (el.dataset.v === h || (el.querySelector('.hy-chips') && nmEls($('hy-new')).some(i => i.value.trim()))) return;
    el.dataset.v = h; el.innerHTML = h; marks();
  }
  function past() { const a = ls.get('names') || []; chipsPut($('hy-past'), a.length ? '<p class="hy-lab">最近のメンバー</p>' + chips(a) : ''); }
  // まだ1つも記録がないときの「最近のメンバー」。大会設定の kouho（前の回の名前）の名簿から出す
  async function seed() {
    for (const kai of C.kouho || []) { const d = await SETTEI.get({ api: C.api, kai }); if (d && !(ls.get('names') || []).length) pastAdd(names(d, 4)); }
  }
  // Halu杯に参加した人（大会設定の sanka）。名簿は受け口から読むだけで、ファイルには名前を置かない。group＝いまの回も読む会、kai＝前の回。端末に覚え、12時間たったら読み直す
  let SAN = ls.get('san'), SANNG = '';   // SANNG: ng＝読めない、kara＝読めたが、だれもいない（欄を出さない）
  async function sanRead() {
    const s = C.sanka;
    if (!s || (SAN && Date.now() - SAN.t < 432e5)) return;
    const now = await fetch(BASE + 'g/' + s.group + '/taikai.json', { cache: 'no-store' }).then(r => r.json()).then(c => c.kai, () => '');
    const ds = await Promise.all([...new Set([now].concat(s.kai))].filter(Boolean).map(kai => SETTEI.get({ api: C.api, kai }))), ng = ds.includes(null);
    // 名簿の人の名前だけ（点数の設定の数字は除く）。読めない回があれば、前に覚えた名前も残し、次に開いたときに読み直す
    const a = [...new Set((ng && SAN ? SAN.a : []).concat(ds.flatMap(d => d ? Object.values(d.roster || {}).map(x => x.normalize('NFC').replace(/\s+/g, ' ').trim()) : [])))].filter(x => x && !/^[\d,:\- ]+$/.test(x)).sort((x, y) => x.localeCompare(y, 'ja'));
    SANNG = a.length ? '' : ng ? 'ng' : 'kara';
    if (a.length) { SAN = { t: ng ? 0 : Date.now(), a }; ls.set('san', SAN); }
  }
  function san() {
    const el = $('hy-san'), a = SAN ? SAN.a : [];
    if (!el) return;
    el.hidden = !a.length && SANNG === 'kara';
    el.querySelector('summary').innerHTML = '<span>' + esc(C.sanka.title) + 'から選ぶ' + (a.length ? '<span style="white-space:nowrap">（' + a.length + '人）</span>' : '') + '</span>';
    const q = el.querySelector('div');
    chipsPut(q, a.length ? chips(a) : SANNG === 'ng' ? '<p class="hy-p">名前の一覧を読めませんでした（通信）。</p><button type="button" class="hy-b">もう一度読む</button>' : '<p class="hy-p">読み込んでいます…</p>');
    if (q.querySelector('.hy-b')) q.querySelector('.hy-b').addEventListener('click', () => { SANNG = ''; san(); sanRead().then(san); });
  }
  const newK = m => { const s = SETTEI.jst(), z = 'bcdfghjkmnpqrstvwxyz23456789', r = () => z[Math.floor(Math.random() * z.length)]; return s.slice(0, 10).replace(/-/g, '') + '-' + m + s.slice(11, 13) + s.slice(14, 16) + r() + r(); };
  async function create() {
    const f = $('hy-new'), m = mode(), v = nmRead(f);
    if (!v) return;
    busy(f, true); say(f, '記録を作っています…', true);
    if (!NK || info(NK).mode !== m) NK = newK(m);   // 通信に失敗して押し直したときは、同じ記録に書く（2つ作らない）
    const j = await SETTEI.post(conf(C, NK), { action: 'roster', names: nmPut(v) });
    if (!good(j)) { busy(f, false); say(f, NG, false); return; }
    pastAdd(v); ss.set('new', { k: NK, d: j.data }); ls.set('reg', NK);
    if (ls.get('reg') !== NK) await ixPut(NK, NK);   // 覚えられない端末（Cookie を全部止めた設定など）は、ここで一覧に置く。ふだんは次の画面で置く（待たせない）
    location.href = url('', NK) + '#qr';
  }

  // 一覧と、記録の中身を読む。正式な記録（全員が承認した）は端末に覚えてあるので、3日より前のものは読み直さない
  async function list() {
    if (LD) return;
    LD = true;
    // 読んでいる間に、この画面で一覧を書き換えたら（元に戻す・空にする）、読み直す
    for (let w = -1; w !== WR;) {
      w = WR;
      if (!LIST) $('hy-list').innerHTML = '<p class="hy-note">読み込んでいます…</p>';
      await reg();
      const ys = seq(Number(today().slice(0, 4)) - Y0 + 1).map(i => String(Y0 + i)), pg = await Promise.all(ys.map(ixRead));
      if (w !== WR) continue;
      if (pg.includes(null)) {
        LD = false;
        if (LIST) return;
        $('hy-list').innerHTML = '<p class="hy-note">これまでの記録を読めませんでした（通信）。</p><button type="button" class="hy-b">もう一度読む</button>';
        $('hy-list').querySelector('button').addEventListener('click', list);
        return;
      }
      const all = [...new Set(pg.flat().flatMap(p => Object.values(p.R)))].filter(x => K_RE.test(x.split(' ')[0])).sort().reverse();
      GONE = all.filter(x => x.includes(' ')).map(x => x.split(' ')[0]); LIST = all.filter(x => !x.includes(' ') && !GONE.includes(x));
      await fill();
    }
    LD = false;
  }
  async function fill() {
    const ks = LIST.slice(0, MAX);
    ks.forEach(k => { if (!DS[k]) { const d = ls.get('r:' + k); if (d) DS[k] = d; } });
    draw();
    await Promise.all(ks.filter(k => !DS[k] || ago(k) <= 3 || !sei(conf(C, k), DS[k])).map(async k => {
      const rc = conf(C, k), d = await SETTEI.get(rc);
      if (d) { DS[k] = d; keep(k, rc, d); } else if (!DS[k]) DS[k] = null;
      draw();
    }));
    const ns = [...new Set(ks.flatMap(k => DS[k] ? names(DS[k], info(k).mode) : []))];
    if (ns.length) { ls.set('names', ns.slice(0, 12)); past(); }   // 一覧の記録の名前だけにする（直した名前の、直す前の形を残さない）
  }
  const rkNow = () => prelimStats().map(x => ({ rank: x.rank, name: dn(x.p), pt: fpt(x.total), neg: x.total < 0 }));   // いまの合計の順位（ページの計算をそのまま使う）
  // 記録1つの順位。計算はトップのページ（index.html の prelimStats）を、その記録の中身で使う（k のないトップでは、ほかに使っていない変数）
  function ranks(rc, d) {
    CFG = rc; MODE = rc.mode; OKA = (rc.return - rc.start) * MODE / 100; PRELIM = []; FINALS = []; LOCKED = []; KUMI0 = null; KATA = null;
    useData(d);
    const n = cols().length, r = { n, rk: n ? rkNow() : [] };
    CFG = null; DATA = null; ROSTER = {}; DATA_ST = 'wait';
    return r;
  }
  const rows = r => r.rk.map(x => '<span class="hy-r' + (x.rank === 1 ? ' c1' : '') + '"><b>' + x.rank + '</b><span>' + esc(x.name) + '</span><i' + (x.neg ? ' class="neg"' : '') + '>' + esc(x.pt) + '</i></span>').join('');
  function draw() {
    if (!LIST) return;   // 元に戻した後の、読み直しを待つ間
    // now＝続いている記録（1日の間。承認を待つ間も）、mada＝日がたっても正式になっていない記録、old＝これまでの記録（全員が承認した記録と、まだ読めていない記録）
    // mi＝「完了」を押さないまま日が変わった記録（いちばん新しい1つだけ）。トップの一番上に、終わらせるボタンと、続きを入れるボタンを出す。
    // 出すのは、その記録に名前を選んで入った端末だけ（2027-01-02 主催「新しく使う人には意味のない表示」）。ほかの端末では、now か mada に出る
    // 日をまたいで打つ会があるので、次の日は、最後に何かを書いてから6時間たってから出す（それまでは「続いている記録」）
    const now = [], mada = [], old = [], mi = [], kire = d => Date.now() - Date.parse(String(d.updated).replace(' ', 'T') + '+09:00') >= 216e5;
    LIST.slice(0, MAX).forEach(k => {
      const i = info(k), m = i.mode, d = DS[k], rc = conf(C, k), st = d ? state(rc, d) : d === null ? 'ng' : 'yomi', day = i.md + '（' + i.w + '）', near = ago(k) <= 1;
      if (st === 'nai' || (st === 'mae' && !near) || (st === 'yomi' && near)) return;   // やめた記録・始めないまま日がたった記録と、どの欄に出すか分からない間は出さない
      const r = d ? ranks(rc, d) : { n: 0, rk: [] }, left = st === 'owari' ? yet(d, m) : [], me = d ? mine(d, m, k) : '', wait = left.length ? '承認がまだ: ' + left.map(p => esc(nmOf(d, p))).join('・') : '';
      if (st === 'naka' && r.n && me && me !== 'P0' && !mi.length && (!near || (ago(k) === 1 && kire(d)))) {
        const to = esc(url('score/', k));
        mi.push('<div class="hy-box hy-mi"><p class="hy-rh"><b>' + day + '</b><span>' + m + '人麻雀・' + r.n + '半荘まで</span></p><p class="hy-p">' + names(d, m).map(esc).join('・') + '</p><p class="hy-msg ng">「完了」が、まだ押されていません。</p>'
          + '<a class="hy-go" href="' + to + '#owari">この記録を<wbr>終わらせる</a><a class="hy-b" href="' + to + '">続きの点数を<wbr>入れる</a></div>');
        return;
      }
      if (near && (st === 'mae' || st === 'naka' || wait)) {
        now.push('<a class="hy-live" href="' + esc(st === 'mae' ? url('', k) + '#qr' : url(st === 'naka' && me ? 'score/' : '', k)) + '"><span class="big">' + (!wait ? m + '人麻雀の続きを開く →' : me && !left.includes(me) ? '承認を待っています →' : '点数を承認する →') + '</span><span>' + day + ' ' + i.time + 'から・'
          + (wait ? r.n + '半荘' : st === 'mae' ? 'ルールを決める前' : r.n ? r.n + '半荘まで入力済み' : 'まだ点数なし') + '</span><span>' + (wait || names(d, m).map(esc).join('・')) + '</span></a>');
        return;
      }
      (st === 'naka' || wait ? mada : old).push('<a class="hy-rec" href="' + esc(url('', k)) + '"><span class="hy-rh"><b>' + day + '</b><span>' + m + '人麻雀' + (r.n ? '・' + r.n + '半荘' : '') + (st === 'naka' ? '（途中）' : '') + '</span></span>' + (st === 'yomi' ? '<span class="hy-note">読み込んでいます…</span>' : st === 'ng' ? '<span class="hy-note">読めませんでした（通信）。</span>' : rows(r) || '<span class="hy-note">点数が入っていません。</span>') + (wait ? '<span class="hy-note">' + wait + '</span>' : '') + '</a>');
    });
    const z = $('hy-mada'), g = mada.length ? '<h2>正式になっていない記録</h2>' + mada.join('') : '';
    if (z.dataset.v !== g) { z.dataset.v = g; z.innerHTML = g; }
    const el = $('hy-now'), h = (now.length ? '<h2>続いている記録</h2>' + now.join('') : '') + (mi.length ? '<h2>まだ終わっていない記録</h2>' + mi.join('') : ''), more = LIST.length - MAX;
    // 名前を打っている間に上の欄が出たときは、打っている欄が動かないように、増えた分だけ画面を送る
    if (el.dataset.v !== h) { const a = document.activeElement, t = a && a.closest && a.closest('#hy-new') ? a.getBoundingClientRect().top : null; el.dataset.v = h; el.innerHTML = h; if (t !== null) scrollBy({ top: a.getBoundingClientRect().top - t, behavior: 'instant' }); }
    const l = (old.join('') || '<p class="hy-note">全員が点数を承認した記録が、ここに残ります。</p>') + (more > 0 ? '<button type="button" class="hy-b hy-more">もっと見る（あと' + more + '件）</button>' : '')
      + (GONE.length ? '<details class="hy-d"><summary>一覧から消した記録（' + GONE.length + '件）</summary><div>' + GONE.map(k => '<div class="hy-g"><span>' + info(k).md + '（' + info(k).w + '） ' + info(k).time + '<br>' + info(k).mode + '人麻雀</span><button type="button" class="hy-b" data-k="' + k + '">元に戻す</button></div>').join('')
        + '<div class="hy-w"><p class="hy-note">空にすると、元に戻せなくなります。<br>「これまでの記録」は消えません。</p><button type="button" class="hy-b hy-clr">この欄を空にする</button></div><p class="hy-msg" role="alert"></p></div></details>' : '');
    const q = $('hy-list');
    if (q.dataset.v === l) return;
    const open = !!q.querySelector('details[open]');
    q.dataset.v = l; q.innerHTML = l;
    if (open && q.querySelector('details')) q.querySelector('details').open = true;
    if (q.querySelector('.hy-more')) q.querySelector('.hy-more').addEventListener('click', () => { MAX += SHOW; fill(); });
    q.querySelectorAll('.hy-g button').forEach(b => b.addEventListener('click', async () => {
      busy(q, true);
      if (await ixPut(b.dataset.k, b.dataset.k)) { WR++; LIST = null; q.dataset.v = ''; list(); } else { busy(q, false); say(q, NG, false); }
    }));
    if (q.querySelector('.hy-clr')) q.querySelector('.hy-clr').addEventListener('click', async () => {
      const ks = GONE;
      if (!confirm('一覧から消した記録（' + ks.length + '件）を空にします。\n空にすると、この画面からは元に戻せません。\n「これまでの記録」は消えません。\nよいですか？')) return;
      busy(q, true); say(q, '空にしています…', true);
      if (!await ixClear(ks)) { busy(q, false); say(q, NG, false); return; }
      WR++; GONE = GONE.filter(k => !ks.includes(k)); q.dataset.v = ''; draw();
      q.insertAdjacentHTML('beforeend', '<p class="hy-msg ok" role="alert">一覧から消した記録を空にしました。</p>');
      list();
    });
  }

  // ---- 点数入力のページに足す欄（ページの render のたびに呼ぶ） ----
  let END = null, INN = null, STOP = null;
  function score(d) {
    if (!END) {
      END = document.createElement('section'); END.id = 'hy-end'; END.className = 'hy-box';
      END.innerHTML = '<p class="hy-lab">全部の半荘が終わったら</p><button type="button" class="hy-go">完了して、<wbr>本日の結果を見る</button><p class="hy-msg" role="alert"></p>';
      END.querySelector('button').addEventListener('click', () => owaru(''));
      INN = document.createElement('details'); INN.id = 'hy-in'; INN.className = 'hy-d';
      INN.innerHTML = '<summary><span>QRを出す・名前を直す<span class="hy-cnt"></span></span></summary><div><p class="hy-p">スマホのカメラで読むと、この記録に入れます。</p>' + qrHtml
        + '<p class="hy-lab">入室した人</p><ul class="hy-mem"></ul><div class="hy-whs"></div><button type="button" class="hy-b hy-re"></button><div id="hy-nmb"></div></div>';
      INN.querySelector('.hy-re').addEventListener('click', () => { PICK = !PICK; inPut(DATA); });
      INN.addEventListener('toggle', () => qrPut(INN), { once: true });
      INN.addEventListener('toggle', () => { if (INN.open) nmForm(); });
      STOP = document.createElement('section'); STOP.id = 'hy-stop'; STOP.className = 'hy-box';
      STOP.innerHTML = '<p class="hy-lab">点数を入れずに終わるとき</p><button type="button" class="hy-b">この記録をやめる</button><p class="hy-msg" role="alert"></p>';
      STOP.querySelector('button').addEventListener('click', () => quit(CFG, STOP));
      $('rulebox').before(END); $('rulebox').after(INN, STOP);
      reg();
    }
    // 点数が入ったら「完了」、1つもない間は「やめる」
    END.hidden = !SETTEI.done(d).length; STOP.hidden = !END.hidden;
    inPut(d);
    if (STEP) atoPut();
    // トップの「この記録を終わらせる」から来たとき。開き直しても、また出ないように、印は外す
    else if (location.hash === '#owari') { history.replaceState(null, '', location.pathname + location.search); if (!END.hidden) owaru(''); }
  }
  // 入室した人と、この端末の人を選ぶ所（PICK＝名前のボタンを出しているか）。この端末の人の入室の印がまだなら、付ける
  let PICK = false;
  function inPut(d) {
    const p = mine(d, CFG.mode), w = INN.querySelector('.hy-whs');
    memPut(INN, CFG, d);
    if (PICK) whoPut(w, CFG, d, x => { PICK = false; if (x) render(x); else inPut(DATA); $('seats').dispatchEvent(new Event('names')); }); else w.innerHTML = w.dataset.v = '';
    INN.querySelector('.hy-re').innerHTML = PICK ? 'やめる' : reT(p);
    hi(CFG, d).then(x => { if (x && !(DATA.updated > x.updated)) render(x); });   // 待つ間に送った点数の返事の方が新しければ、そのまま
  }
  function nmForm() {
    const el = INN.querySelector('#hy-nmb');
    el.innerHTML = '<p class="hy-lab">名前</p>' + nmIn(names(DATA, CFG.mode)) + '<p class="hy-msg" role="status"></p><button type="button" class="hy-b">この名前にする</button>';
    nmKeys(el); el.dataset.n = names(DATA, CFG.mode).join('\n');
    el.querySelector('button').addEventListener('click', async () => { const d = await rename(CFG, el); if (d) { render(d); say(el, '✓ 名前を直しました。', true); } });
  }

  // ---- 点数を送った直後と、終わるときの画面（2027-01-02 主催「うん、この形で作って」。1半荘を送った後、「完了」を押さないまま止まった記録があったため） ----
  // STEP: ato＝続けるか、ここで終わるかを選ぶ（点数を送った端末にだけ出す）、chip＝チップの枚数を入れる（チップありだけ）、kaku＝最後の確かめ、''＝出していない。
  // 出している間は、点数の欄と集計を隠す（消さないので、打ちかけの点数は残る）。MAE＝「戻る」で戻る所（ato か ''）、SENT＝送れた知らせ、KM＝最後の確かめに出ている中身の目印
  let ATO = null, STEP = '', MAE = '', SENT = '', KM = '';
  const sent = t => { SENT = t; step('ato'); };
  const owaru = m => { MAE = m; if (SETTEI.chip(CFG, ROSTER).on) step('chip'); else kaku(m ? ATO : END); };
  function step(s) {
    const box = $('chipbox'), root = document.documentElement;
    if (!ATO) { ATO = document.createElement('section'); ATO.id = 'hy-ato'; $('entry').prepend(ATO); }
    if (box && ATO.contains(box)) { CHIPBOX.fin(null); box.open = false; END.before(box); }   // チップの欄は、元の所から借りている
    STEP = s; ATO.hidden = !s; root.classList.toggle('hy-ow', !!s);
    if (!s) { ATO.innerHTML = ''; ($('h2entry').closest('.hy-hr') || $('h2entry')).scrollIntoView(); return; }
    const on = (q, f) => ATO.querySelector(q).addEventListener('click', f), msg = '<p class="hy-msg" role="alert"></p>', back = '<button type="button" class="hy-b hy-bk">戻る</button>';
    ATO.innerHTML = s === 'ato' ? '<h2 tabindex="-1" class="hy-ok">✓ ' + esc(SENT) + '</h2><div class="hy-box"><p class="hy-lab hy-t"></p><div class="hy-rs"></div></div><div class="hy-box hy-q"><p class="hy-lab">このあと、どうしますか？</p><button type="button" class="hy-go hy-nx"></button><button type="button" class="hy-go hy-ed">今日はここで<wbr>終わる</button>' + msg + '</div>'
      : s === 'chip' ? '<h2 tabindex="-1">終わる前に、<wbr>チップを数える</h2><div class="hy-cb"></div><button type="button" class="hy-b hy-no">チップを足さずに<wbr>終わる</button>' + back + msg
      : '<h2 tabindex="-1" class="hy-h"></h2><div class="hy-box"><p class="hy-lab hy-t"></p><div class="hy-rs"></div></div><p class="hy-c"></p><p class="hy-p">次の画面で' + CFG.mode + '人全員が承認すると、正式な記録になります。それまでは、続きに戻せます。</p>' + msg + '<button type="button" class="hy-go">完了して、<wbr>本日の結果を見る</button>' + back;
    if (s === 'ato') { on('.hy-nx', () => step('')); on('.hy-ed', () => owaru('ato')); }
    if (s === 'chip') {
      ATO.querySelector('.hy-cb').append(box); box.open = true;
      CHIPBOX.fin(ok => ok ? step('kaku') : kaku(ATO));   // 送れたときの返事は、いちばん新しい中身
      on('.hy-no', () => kaku(ATO)); on('.hy-bk', () => step(MAE));
    }
    if (s === 'kaku') { on('.hy-go', finish); on('.hy-bk', () => step(SETTEI.chip(CFG, ROSTER).on ? 'chip' : MAE)); }
    atoPut();
    if (STEP !== s) return;
    ATO.scrollIntoView(); ATO.querySelector('h2').focus({ preventScroll: true });
  }
  // 出ている画面の中身だけを、いまの点数に合わせる（受け口を読むたびに呼ぶ）
  function atoPut() {
    const n = cols().length, k = SETTEI.chip(CFG, ROSTER), nx = nextRound(), put = (q, h) => { const e = ATO.querySelector(q); if (e.dataset.v !== h) { e.dataset.v = h; e.innerHTML = h; } };
    if (!n) return step('');   // ほかの端末で、点数が取り消された
    if (STEP === 'chip') { if (!k.on) return step('kaku'); ATO.querySelector('.hy-no').hidden = !!k.end; return; }   // ほかの端末で、チップが「なし」になった
    put('.hy-rs', rows({ rk: rkNow() }));
    if (STEP === 'ato') { put('.hy-t', 'いまの合計（' + n + '半荘）'); ATO.querySelector('.hy-nx').hidden = !nx; put('.hy-nx', '続けて<wbr>' + nx + '半荘目を打つ'); return; }
    KM = mark(DATA, CFG.mode);
    put('.hy-h', n + '半荘で<wbr>終わります');
    put('.hy-t', (!k.on ? '合計' : k.end ? 'チップを足した合計' : 'チップを足していない合計') + (SETTEI.hasu(ROSTER) === 2 ? '<wbr>（次の画面で、五捨六入します）' : ''));
    put('.hy-c', EDITING && !untouched() ? '【注意】' + $('qround').value + '半荘目に、まだ送っていない点数があります。' : '');
  }
  // 最後の確かめを出す。ほかの端末で入れた半荘があるか、もう完了していることがあるので、読み直してから出す
  async function kaku(el) {
    busy(el, true); say(el, '最新の点数を確かめています…', true);
    const d = await SETTEI.get(CFG);
    busy(el, false); say(el, d ? '' : NG, false);
    if (!d) return;
    render(d);
    if (state(CFG, d) === 'naka' && SETTEI.done(d).length) step('kaku');
  }
  async function finish() {
    const k = KM;   // 押したときに出ていた中身。読み直した中身と違えば、完了しないで、新しい中身を見てもらう
    busy(ATO, true); say(ATO, '結果を出しています…', true);
    const d = await SETTEI.get(CFG);
    if (!d) { busy(ATO, false); say(ATO, NG, false); return; }
    render(d);
    if (state(CFG, d) !== 'naka' || STEP !== 'kaku') return;
    if (mark(d, CFG.mode) !== k) { busy(ATO, false); say(ATO, 'ほかの端末で、点数か設定が変わりました。確かめて、もう一度押してください。', false); return; }
    const j = await SETTEI.post(CFG, { action: 'lock', rounds: seq(CFG.prelim).map(i => String(i + 1)), on: true });
    if (!good(j)) { busy(ATO, false); say(ATO, NG, false); return; }
    keep(K, CFG, j.data);
    if (!await ixPut(K, K)) ls.set('reg', K);   // 一覧にまだなければ（作った端末が閉じたときなど）、ここで置く
    go(url('', K));
  }

  // ---- 結果のページに足す欄（index.html の render のたびに呼ぶ） ----
  // SEAL＝点数の承認（最終順位のすぐ下）、BAR＝自分の承認のボタン（画面の下に出しておく）、FIN＝直す・消す（全員が承認するまで）。
  // 正式な記録には、直すボタンも消すボタンも出さない（主催 2026-12-27「削除修正は４人が承認しているのでそのボタンはいらない」）。結果を送るボタンは置かない（同「ページを送られたら不特定多数が使ってパンクする場合がある」）
  let SEAL = null, BAR = null, FIN = null;
  function kekka(c, d) {
    keep(K, c, d);
    if (!FIN) {
      SEAL = document.createElement('section'); SEAL.id = 'hy-seal'; SEAL.className = 'hy-box';
      BAR = document.createElement('div'); BAR.id = 'hy-bar'; BAR.hidden = true;
      FIN = document.createElement('div'); FIN.id = 'hy-fin';
      FIN.innerHTML = '<details class="hy-d"><summary>この記録を直す・消す</summary><div>'
        + '<p class="hy-p">点数・名前・ルールを直すときは、点数の入力に戻します。直したら、もう一度「完了」を押してください。承認も、やり直しになります。</p><button type="button" class="hy-b hy-re">点数の入力に戻す</button>'
        + '<p class="hy-p">一覧から消した記録は、トップの一番下から元に戻せます。</p><button type="button" class="hy-b hy-del">一覧から消す</button><p class="hy-msg" role="alert"></p></div></details>';
      $('result').after(SEAL); $('main').append(FIN, BAR);
      const on = (s, f) => FIN.querySelector(s).addEventListener('click', f);
      on('.hy-re', () => back(c, FIN));
      on('.hy-del', async () => {
        if (!confirm('この記録を、トップの一覧から消します。よいですか？')) return;
        busy(FIN, true); say(FIN, '消しています…', true);
        if (await kimari(c, FIN)) return;
        if (!await ixPut(K, K + ' x')) { busy(FIN, false); say(FIN, NG, false); return; }
        go(url(''));
      });
      SEAL.addEventListener('click', e => {
        const b = e.target.closest('button'), m = c.mode;
        if (!b) return;
        if (b.dataset.q) approve(c, b.dataset.q);
        else if (b.matches('.hy-ng')) back(c, SEAL);
        else if (b.matches('.hy-re')) { PICK = !PICK; seal(c, DATA); }
        else if (b.matches('.hy-see')) { meNew(DATA, m, 'P0'); PICK = false; seal(c, DATA); }
      });
      BAR.addEventListener('click', e => {
        if (!e.target.closest('button')) return;
        const p = mine(DATA, c.mode);
        if (p) approve(c, p); else SEAL.scrollIntoView({ block: 'center' });
      });
    }
    seal(c, d);
  }
  // 承認の欄。全員がそろうまで、「最新に更新」を出す
  const hm = x => x.slice(4, 6) + ':' + x.slice(6);
  function seal(c, d) {
    const m = c.mode, o = oks(d, m), left = ps(m).filter(p => !o[p]), me = mine(d, m), who = !me || PICK, nm = p => esc(nmOf(d, p));
    let h, b = '';
    FIN.hidden = !left.length;
    if (!left.length) {
      // 最後に承認した時刻（年をまたいだ分は、後にする）
      const t = Object.values(o).sort((x, y) => { const f = z => (z.slice(0, 4) < K.slice(4, 8) ? '1' : '0') + z; return f(x) < f(y) ? 1 : -1; })[0];
      h = '<h2>✓ 正式な記録</h2><p class="hy-p">' + m + '人全員が、点数を承認しました<span style="white-space:nowrap">（' + Number(t.slice(0, 2)) + '月' + Number(t.slice(2, 4)) + '日 ' + hm(t) + '）。</span></p>';
      if (!BAR.hidden) b = '<p class="hy-st" role="status">✓ 全員が承認しました。<wbr>正式な記録です。</p>';   // 見ている間にそろったときだけ
    } else {
      h = '<div class="hy-hr"><h2>点数の承認<span class="hy-cnt"><wbr>（' + (m - left.length) + '／' + m + '人）</span></h2>' + udB + '</div>' + udM + '<p class="hy-p">' + m + '人全員が承認すると、正式な記録として残ります。その後は、直せません。</p>';
      if (who) h += '<p class="hy-lab">あなたは、どなたですか？</p><div class="hy-whs"></div>' + seeB + (me ? '<button type="button" class="hy-b hy-re">やめる</button>' : '');
      else {
        const ot = me === 'P0' ? [] : left.filter(p => p !== me);
        h += '<ul class="hy-mem">' + ps(m).map(p => '<li><span>' + nm(p) + (p === me ? '<small>（あなた）</small>' : '') + '</span><small>' + (o[p] ? '✓ ' + hm(o[p]) : 'まだ') + '</small></li>').join('') + '</ul><p class="hy-note">ほかの人の画面が変わらないときは、「最新に更新」を押してもらってください。</p>'
          + '<div class="hy-2"><button type="button" class="hy-b hy-ng">点数が違うので<wbr>直す</button><button type="button" class="hy-b hy-re">' + reT(me) + '</button></div>'
          + (ot.length ? '<details class="hy-d"><summary>スマホがない人の分を承認する</summary><div><p class="hy-p">本人に点数を見てもらってから、押してください。</p>' + ot.map(p => '<button type="button" class="hy-b" data-q="' + p + '">' + nm(p) + 'さんの分を<wbr>承認する</button>').join('') + '</div></details>' : '');
      }
      h += '<p class="hy-msg" role="alert"></p>';
      if (!me) b = '<button type="button" class="hy-go">名前を選んで<wbr>承認する</button>';
      else if (me !== 'P0' && !PICK) b = o[me] ? '<p class="hy-st" role="status">✓ 承認しました。<wbr>あと ' + left.map(p => nm(p) + 'さん').join('・') + '</p>'
        : '<p class="hy-msg" role="alert"></p><button type="button" class="hy-go"><span><small>' + nm(me) + 'さん</small>この点数を承認する</span></button>';
    }
    if (SEAL.dataset.v !== h) {
      const op = !!SEAL.querySelector('details[open]');
      SEAL.dataset.v = h; SEAL.innerHTML = h;
      if (op && SEAL.querySelector('details')) SEAL.querySelector('details').open = true;
    }
    if (left.length && who) whoPut(SEAL.querySelector('.hy-whs'), c, d, x => { PICK = false; if (x) fresh(c, x); else seal(c, DATA); }, (x, p) => oks(x, m)[p] ? '✓ 承認済み' : '');
    if (BAR.dataset.v !== b) { BAR.dataset.v = b; BAR.innerHTML = b; }
    BAR.hidden = !b;
    RF = left.length ? () => get1(c, x => fresh(c, x)) : null; udPut();
    hi(c, d).then(x => { if (x) fresh(c, x); });   // 選び直したときに、前の人の承認を外す
  }
  // p さんの分を承認する。押したときに読み直し、出していた点数（k＝その目印。読み直す前に取る＝待つ間に画面が新しくなっても、見ていない点数を承認しない）と違えば、承認しないで出し直す
  async function approve(c, p) {
    const m = c.mode, el = p === mine(DATA, m) ? BAR : SEAL, n = nmOf(DATA, p) + 'さん', x = prelimStats().find(a => a.p === p), k = mark(DATA, m);
    if (!confirm(n + ' ' + x.rank + '位 ' + fpt(x.total) + '\n' + (el === BAR ? 'この点数を承認します。\n全員が承認した後は、直せません。よいですか？' : n + '本人が、点数を確かめましたか？\n「OK」を押すと、' + n + 'の分を承認します。\n全員が承認した後は、直せません。'))) return;
    busy(el, true); say(el, '承認しています…', true);
    const d = await SETTEI.get(c);
    if (d && state(c, d) !== 'owari') alert('ほかの端末で、点数の入力に戻されています。\n承認は、していません。');
    if (d && (state(c, d) !== 'owari' || mark(d, m) !== k)) { busy(el, false); fresh(c, d); say(el, '点数が直されました。確かめてから、もう一度押してください。', false); return; }
    const v = '1,' + k + ',' + SETTEI.jst().replace(/\D/g, '').slice(4), y = d && await put(c, { [seat(p)]: v });
    busy(el, false);
    if (!y) { say(el, NG, false); return; }
    say(el, '', true);
    if (el === BAR) meSet(Object.assign({}, meGet(), { v }));
    fresh(c, y);
  }
  // 受け口を読み直した・書いた後の中身で、結果のページを出し直す。点数や名前が同じなら、承認の欄だけ
  function fresh(c, d) {
    if (still(c, d)) return;
    const same = mark(d, c.mode) === mark(DATA, c.mode);
    useData(d); saveFinal(c, d);
    if (same) kekka(c, d); else render();
  }
  // 直す・消すの前に読み直す。前の画面のまま押すまでの間に、全員が承認していれば、正式な記録の画面に出し直して true（読めないときも true）
  async function kimari(c, el) {
    const d = await SETTEI.get(c);
    if (d && !sei(c, d)) return false;
    busy(el, false); say(el, d ? '' : NG, false);
    if (d) { fresh(c, d); alert('全員が承認して、正式な記録になっています。もう直せません。'); }
    return true;
  }
  // 点数の入力に戻す（全員が承認するまで）
  async function back(c, el) {
    if (!confirm('点数の入力に戻します。\nほかの人の画面も、点数の入力に変わります。\n点数・名前・ルールを直すと、承認はやり直しになります。よいですか？')) return;
    busy(el, true); say(el, '戻しています…', true);
    if (await kimari(c, el)) return;
    const j = await SETTEI.post(c, { action: 'lock', rounds: seq(c.prelim).map(x => String(x + 1)), on: false });
    if (!good(j)) { busy(el, false); say(el, NG, false); return; }
    ls.set('r:' + K, null); go(url('score/', K));
  }
  // 結果のページが受け口を読み直したとき。続きに戻っていたら、点数入力へ移って true
  function still(c, d) {
    seen(d);
    if (state(c, d) === 'owari') return false;
    ls.set('r:' + K, null); go(url('score/', K));
    return true;
  }

  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
.hy-box{margin:0 0 14px;padding:14px;border:1px solid var(--line);border-radius:12px;background:var(--card)}
.hy-box[hidden]{display:none!important}
.hy-p{margin:0 0 12px;font-size:1.0625rem;line-height:1.6;text-wrap:pretty}
.hy-lab{margin:14px 0 8px;font-size:1.0625rem;font-weight:700;line-height:1.45}
.hy-note{display:block;margin:10px 0 0;color:var(--muted);font-size:1rem;line-height:1.55;text-wrap:pretty}.hy-note:empty{display:none}
.hy-msg{margin:12px 0 0;font-size:1.0625rem;font-weight:700;line-height:1.5}.hy-msg:empty{display:none}.hy-msg.ok{color:var(--ok)}.hy-msg.ng{color:var(--ng)}
.hy-go,.hy-b{display:flex;align-items:center;justify-content:center;width:100%;margin:14px 0 0;padding:8px 14px;border-radius:10px;font-family:inherit;line-height:1.35;text-align:center;text-decoration:none;cursor:pointer;word-break:keep-all;overflow-wrap:anywhere}
.hy-go{min-height:60px;border:0;background:var(--accent);color:var(--accent-fg);font-size:1.25rem;font-weight:700}
.hy-b{min-height:52px;border:1px solid var(--field);background:#fff;color:var(--fg);font-size:1.0625rem}
.hy-go:disabled,.hy-b:disabled{opacity:.5;cursor:default}
:is(.hy-go,.hy-b,.hy-man,.hy-live,.hy-rec,.hy-chips button,.hy-who button):focus-visible{outline:3px solid var(--focus);outline-offset:2px}
/* 使い方の入口は、ロゴの右に置く。入りきらない幅では、下の段に出る */
.hy-hd{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 8px}.hy-hd .logo{flex:none}.hy-hd .sub{flex-basis:100%}
.hy-man{display:flex;align-items:center;gap:8px;min-height:52px;padding:6px 14px 6px 12px;border:1px solid var(--field);border-radius:10px;background:#fff;color:var(--fg);font-size:1.125rem;font-weight:700;line-height:1.35;text-decoration:none;white-space:nowrap}
.hy-man span{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--accent);color:var(--accent-fg);font-size:1.0625rem;line-height:1}
@media (max-width:340px){.hy-man{padding:6px 12px}.hy-man span{display:none}}
.hy-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
/* 見出しと、その右の「最新に更新」（下の段は、読んだ時刻） */
.hy-hr{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 10px;margin:26px 0 8px}
html .hy-hr.hy-hr.hy-hr>h2{flex:1 1 5.5em;margin:0}
.hy-ud{flex:none;flex-direction:column;width:auto;min-width:8em;margin:0;line-height:1.3}
.hy-ud small{color:var(--muted);font-size:1rem;font-variant-numeric:tabular-nums}.hy-ud small:empty{display:none}
.hy-udm{margin:0 0 10px;color:var(--ng);font-size:1.0625rem;font-weight:700;line-height:1.5}.hy-udm:empty{display:none}
#heya>h2:first-child{margin-top:8px}
#heya>.hy-go{margin:0 0 14px}
.hy-seg{display:grid;grid-template-columns:1fr 1fr;gap:8px}
html .hy-seg label{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;min-height:60px;margin:0;border:1px solid var(--field);border-radius:10px;background:#fff;font-size:1.25rem;font-weight:700;cursor:pointer}
.hy-seg input{width:24px;height:24px;margin:0;accent-color:var(--accent)}
@supports selector(label:has(input)){
.hy-seg input{position:absolute;opacity:0;width:100%;height:100%;cursor:pointer}
html .hy-seg label:has(input:checked){border:2px solid var(--accent);background:var(--accent);color:var(--accent-fg)}
.hy-seg label:has(input:checked)::before{content:"✓"}
.hy-seg label:has(input:focus-visible){outline:3px solid var(--focus);outline-offset:2px}
}
.hy-nm{margin-top:6px}
html .hy-nm label{display:grid;grid-template-columns:1.4em minmax(0,1fr);align-items:center;gap:8px;margin:8px 0 0;font-size:1.25rem;font-weight:700}
html .hy-nm label[hidden]{display:none}
.hy-nm label span{color:var(--muted);text-align:center;font-variant-numeric:tabular-nums}
html .hy-nm.hy-nm.hy-nm input{width:100%;min-height:56px;padding:0 12px;border:2px solid var(--field);border-radius:8px;background:#fff;color:var(--fg);font-family:inherit;font-size:1.25rem;font-weight:700}
@media (max-width:340px){html .hy-nm.hy-nm.hy-nm input{padding:0 6px}}
/* 確定のボタンと知らせは、名前の一覧が長くても、画面の下に出しておく */
.hy-fix{position:sticky;bottom:0;z-index:2;margin:0 -14px;padding:14px 14px 10px;background:linear-gradient(to bottom,transparent,var(--card) 12px)}
.hy-fix .hy-go{margin:0}.hy-fix .hy-msg{margin:0 0 10px;padding-top:4px}
body:has(#hy-new) .top{display:none}
#hy-san{margin-bottom:0}
.hy-chips{display:flex;flex-wrap:wrap;gap:8px}
.hy-chips button{min-height:48px;padding:4px 14px;border:1px solid var(--field);border-radius:24px;background:#fff;color:var(--fg);font-family:inherit;font-size:1.125rem;text-wrap:balance;cursor:pointer}
.hy-chips button[aria-pressed=true]{border:2px solid var(--accent);background:var(--soft);font-weight:700}
.hy-chips button[aria-pressed=true]::before{content:"✓ "}
.hy-code{min-height:min(74vw,290px)}
.hy-code svg{display:block;width:min(74vw,290px);max-width:100%;margin:0 auto}
.hy-mem{margin:0;padding:0;list-style:none;font-size:1.25rem;font-weight:700;line-height:1.5}
.hy-mem li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:10px;padding:5px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}.hy-mem li:first-child{border-top:0}
.hy-mem small,.hy-who small,.hy-cnt{color:var(--muted);font-size:1rem;font-weight:400}.hy-mem small,.hy-cnt{white-space:nowrap}h2 .hy-cnt{color:inherit}
.hy-who{display:grid;gap:10px}
.hy-who button{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;min-height:60px;padding:8px 14px;border:2px solid var(--accent);border-radius:10px;background:#fff;color:var(--fg);font-family:inherit;font-size:1.375rem;font-weight:700;line-height:1.35;text-align:left;overflow-wrap:anywhere;cursor:pointer}
.hy-who button[aria-pressed=true]{background:var(--soft)}
.hy-w{margin:12px 0 0;padding-top:12px;border-top:1px solid var(--line)}
.hy-live{display:block;margin:0 0 10px;padding:14px 16px;border-radius:12px;background:var(--accent);color:var(--accent-fg);text-decoration:none}
.hy-live span{display:block;font-size:1.0625rem;line-height:1.55;word-break:keep-all;overflow-wrap:anywhere}.hy-live .big{font-size:1.375rem;font-weight:700;line-height:1.4}
.hy-rec{display:block;margin:0 0 10px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--fg);text-decoration:none}
.hy-rh{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 10px;margin-bottom:4px;font-size:1rem;line-height:1.55}.hy-rh b{font-size:1.125rem}
.hy-r{display:grid;grid-template-columns:1.7em minmax(0,1fr) auto;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--line);font-size:1.25rem;line-height:1.4}
.hy-r b{display:grid;place-items:center;height:1.6em;border:1px solid var(--field);border-radius:6px;font-size:1.0625rem}
.hy-r.c1 b{border-color:var(--accent);background:var(--accent);color:var(--accent-fg)}
.hy-r>span{overflow-wrap:anywhere}.hy-r i{font-style:normal;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.hy-r i.neg{color:var(--ng)}
html .hy-d.hy-d{margin:14px 0;padding:0;border:1px solid var(--line);border-radius:12px;background:var(--card)}
html .hy-d.hy-d>summary{min-height:52px;margin:0;padding:8px 12px;font-size:1.0625rem;text-wrap:balance;cursor:pointer}.hy-d>div{padding:0 14px 14px}
.hy-g{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:1.0625rem;line-height:1.5}.hy-g .hy-b{margin:0}.hy-d .hy-w .hy-note{margin:0}
#entry :is(#hy-end,#hy-stop){margin:14px 0}:is(#hy-end,#hy-stop) .hy-lab{margin-top:0}
#hy-stop .hy-b{margin-top:0}
/* 完了は1日に1回だけ。何度も押す「送信する」と見分けがつくように、白地にする */
#hy-end .hy-go{margin-top:0;border:2px solid var(--accent);background:#fff;color:var(--accent)}
/* 点数を送った直後と、終わるときの画面。出している間は、点数の欄と集計を隠す */
html.hy-ow #entry>:not(#hy-ato),html.hy-ow #entry~*{display:none!important}
#hy-ato[hidden],#hy-ato button[hidden]{display:none}#hy-ato h2{margin-top:8px;outline:0;text-wrap:balance}#hy-ato .hy-ok{color:var(--ok)}#hy-ato .hy-lab{margin-top:0}#hy-ato .hy-r:first-child{border-top:0}
#hy-ato .hy-q{border:2px solid var(--accent)}#hy-ato .hy-q .hy-lab{margin-bottom:0;font-size:1.25rem}#hy-ato .hy-ed{border:2px solid var(--accent);background:#fff;color:var(--accent)}
#hy-ato .hy-c{margin:0 0 12px;color:var(--ng);font-size:1.0625rem;font-weight:700;line-height:1.5}#hy-ato .hy-c:empty{display:none}
#hy-ato #chipbox{margin:0}#hy-ato #chipbox>summary{display:none}
.hy-mi{border:2px solid var(--ng)}.hy-mi .hy-rh{margin:0 0 2px}.hy-mi .hy-p,.hy-mi .hy-msg{margin:0}
#hy-fin{margin-top:20px}
#hy-seal{margin-top:14px}#hy-seal h2,#hy-seal .hy-hr{margin:0 0 6px}#hy-seal .hy-note{margin:4px 0 0}#hy-seal>.hy-p:last-child,#hy-seal .hy-d.hy-d{margin-bottom:0}
/* 承認のボタンは、自分が承認するまで、画面の下に出しておく */
#hy-bar{position:sticky;bottom:0;z-index:2;padding:16px 0 10px;background:linear-gradient(to bottom,transparent,var(--bg) 14px)}#hy-bar[hidden]{display:none}
#hy-bar .hy-go{margin:0}#hy-bar .hy-go small{display:block;font-size:1rem;font-weight:400}#hy-bar .hy-msg{margin:0 0 8px}
.hy-st{margin:0;padding:12px 14px;border:2px solid var(--accent);border-radius:10px;background:var(--card);font-size:1.0625rem;font-weight:700;line-height:1.5;word-break:keep-all;overflow-wrap:anywhere}
@media (max-width:319px){#hy-seal .hy-2{gap:0}.hy-box{padding:12px 10px}.hy-fix{margin:0 -10px;padding:14px 10px 10px}.hy-2{grid-template-columns:1fr;gap:0}html .hy-seg label{font-size:1.0625rem;gap:4px}}` }));

  return { K, conf, doc, top, leave, still, score, sent, kekka, me, yomu, miss, sumi, osite };
})();
