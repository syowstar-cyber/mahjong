// Halu雀（2026-12-24 主催「トップには今日のメンバーを選択できる画面にする／１人が４人もしくは３人を選択し確定したら、QRが表示され記録がスタートされる／
// 他の３人、もしく２人はそのQRを読んでその記録に入る／ルールを設定し、確定したら点数記録の画面／完了すると本日の結果がでる／この結果はHalu雀として残っていく」）。
// taikai.json に "heya"（受け口の回の名前の頭）がある会だけの、トップ・点数入力・個人成績・オーラスと、会のルール・早見表のページが読む。ほかの会は読まない。
// 置き場と決まりの説明は kai/README.md の「記録ごとに回を分ける会」。点数の計算はここに書かない（トップの prelimStats と settei.js を使う）。直したら、読む8ページ（index・score・kojin・oras と、g/halujan/ の rule・rule4・tensu・tensu4）の ?v= を上げる。
//
// 記録1つ＝受け口の回1つ。記録の名前 k＝「日付-人数・始めた時刻・2字」（例 20261226-41305bk＝2026-12-26 の4人麻雀・13:05）。URL は ?g=halujan&k=<k>、回の名前は <heya>-<k>（24字ちょうど）。
//   名簿 P1〜P4＝メンバー、P10〜P98＝点数の設定（settei.js）。P93 が入っていれば、始まっている。受け口の locked に1〜20半荘目が全部入っていれば、完了している。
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
  const okuru = () => url('', K) + '&openExternalBrowser=1';   // 人に渡す URL（QR・「URLを送る」・「この結果を送る」）。LINE で開いても、Safari や Chrome で開く（kai/README.md の「ホーム画面のアプリ」）
  const docUrl = f => BASE + 'g/' + G + '/' + f + (info(K).mode === 3 ? '' : '4') + '.html?k=' + K;   // この記録のルール（rule）・早見表（tensu）
  // ほかのページへ移る。移る間に、違う画面を一瞬出さない（8秒たっても移れなければ、また出す）
  const go = u => { const s = document.body.style; s.visibility = 'hidden'; setTimeout(() => { s.visibility = ''; }, 8000); location.replace(u); };
  let C = null;   // 大会設定（taikai.json のまま）
  let QT = false;   // 記録をやめている間（自動の読み直しで、ほかの画面に変えない）

  // この端末に覚える物。r:<k>＝完了した記録の中身（すぐ出すため）、names＝最近のメンバー、san＝Halu杯に参加した人、reg＝一覧にまだ置けていない記録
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
  // 受け口を読むたびに、トップの外のページが呼ぶ。記録のページへ移るときは true（始まっていない・やめた・点数入力を見ている間に完了した）
  function leave(c, d) {
    if (QT) return true;
    const st = state(c, d);
    keep(K, c, d);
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
    if (st === 'owari') { if (late || (VIEW && VIEW !== 'yomi')) { go(url('', K)); return null; } return result(rc, d); }
    if (st === 'naka') { go(url('score/', K)); return null; }
    if (st === 'mae') { const was = LAST; LAST = d; if (VIEW === 'yomi' || VIEW === 'ng') view(rc, location.hash === '#qr' ? 'qr' : 'wait'); else if (was && VIEW !== 'names' && VIEW !== 'rule' && String(names(was, 4)) !== String(names(d, 4))) view(rc, VIEW); watch(rc); return null; }
    if (st === 'ng' && VIEW !== 'yomi' && VIEW !== 'ng') return null;   // 待っている間の一時的な失敗は、出さない
    VIEW = st; head('');
    box().innerHTML = '<div class="hy-box"><p class="hy-p">' + (st === 'ng' ? '記録を読めませんでした（通信）。' : 'この記録は見つかりません。やめた記録か、URLが違います。') + '</p>' + (st === 'ng' ? '<button type="button" class="hy-go">もう一度読む</button>' : '') + '<a class="hy-b" href="' + esc(url('')) + '">' + esc(C.title) + 'のトップへ</a></div>';
    if (st === 'ng') BOX.querySelector('.hy-go').addEventListener('click', () => { VIEW = 'yomi'; box().innerHTML = ''; $('sub').textContent = '読み込み中…'; SETTEI.get(rc).then(x => enter(rc, x, true)); });
    return null;
  }
  // ほかの端末でルールが決まったかを、画面に出ている間だけ見る。はじめの10分は5秒ごと、後は30秒ごと
  let WT = 0, T0 = 0, RD = false;
  function watch(rc) {
    if (WT) return;
    T0 = Date.now(); let last = T0;
    WT = setInterval(async () => {
      if (document.hidden || RD || Date.now() - last < (Date.now() - T0 < 600e3 ? 5000 : 30000)) return;
      RD = true; last = Date.now();
      const d = await SETTEI.get(rc);
      RD = false; last = Date.now();
      if (d) enter(rc, d, true);
    }, 1000);
  }
  // ルールを決める前の画面。qr＝作った端末、wait＝QRで入った端末、rule＝ルールを決める、names＝名前を直す
  let HOME1 = '';   // rule・names から戻る先
  function view(rc, v) {
    const m = rc.mode, ns = names(LAST, m), el = box(), mem1 = '<ul class="hy-mem">' + ns.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
    VIEW = v; if (v === 'qr' || v === 'wait') HOME1 = v;
    head(info(K).md + '（' + info(K).w + '） ' + m + '人麻雀');
    const on = (s, f) => el.querySelector(s).addEventListener('click', f), back = '<button type="button" class="hy-b hy-back">もどる</button>';
    if (v === 'qr') {
      el.innerHTML = '<h2>ほかの' + (m - 1) + '人に、QRを見せる</h2><div class="hy-box"><p class="hy-p">スマホのカメラで読むと、この記録に入れます。</p>' + qrHtml + '</div>'
        + '<button type="button" class="hy-go">ルールの設定へ<wbr>進む</button><h2>メンバー</h2><div class="hy-box">' + mem1 + '<div class="hy-2"><button type="button" class="hy-b hy-ed">名前を直す</button><button type="button" class="hy-b hy-quit">この記録を<wbr>やめる</button></div><p class="hy-msg" role="status"></p></div>';
      qrPut(el); awake();
      on('.hy-go', () => view(rc, 'rule')); on('.hy-ed', () => view(rc, 'names')); on('.hy-quit', () => quit(rc, el));
    } else if (v === 'wait') {
      el.innerHTML = '<h2>この記録に入りました</h2><div class="hy-box">' + mem1 + '<p class="hy-p hy-w">ルールが決まるのを待っています。決まると、点数の画面に変わります。</p><button type="button" class="hy-b hy-go2">この端末で<wbr>ルールを決める</button></div>'
        + '<details class="hy-d"><summary>ほかの人を入れる（QR）</summary><div>' + qrHtml + '</div></details>';
      on('.hy-go2', () => view(rc, 'rule'));
      el.querySelector('details').addEventListener('toggle', e => qrPut(e.target), { once: true });
    } else if (v === 'rule') {
      el.innerHTML = '<section id="settei" aria-labelledby="settei-h"></section>' + back;
      SETTEI.box($('settei'), rc, () => {}, { d: LAST, done: d => { VIEW = 'yomi'; enter(rc, d, true); } });
      on('.hy-back', () => view(rc, HOME1));
    } else {
      el.innerHTML = '<h2>名前を直す</h2><div class="hy-box">' + nmIn(ns) + '<p class="hy-msg" role="alert"></p><button type="button" class="hy-go">この名前にする</button>' + back + '</div>';
      nmKeys(el);
      on('.hy-go', async () => { const d = await rename(rc, el); if (d) { LAST = d; view(rc, HOME1); } });
      on('.hy-back', () => view(rc, HOME1));
    }
    scrollTo(0, 0);
  }
  // 欄の名前を受け口へ書く。書けたら受け口の中身、だめなら null（知らせは出してある）
  async function rename(rc, el) {
    const v = nmRead(el);
    if (!v) return null;
    busy(el, true); say(el, '保存しています…', true);
    const j = await SETTEI.post(rc, { action: 'roster', names: nmPut(v) });
    busy(el, false);
    if (!good(j)) { say(el, NG, false); return null; }
    pastAdd(v); say(el, '', true);
    return j.data;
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
    if (d && SETTEI.done(d).length) {
      busy(el, false); say(el, '', true);
      if (!s) enter(rc, d, true);
      else { render(d); if (END && !END.hidden) { say(END, 'ほかの端末で点数が入ったので、やめませんでした。', false); END.scrollIntoView({ block: 'center' }); } }
      return;
    }
    QT = true;
    const j = d && await SETTEI.post(rc, { action: 'roster', names: Object.fromEntries(ps(rc.mode).concat(Object.keys(d.roster || {})).map(p => [p, ''])) });
    if (!good(j)) { QT = false; busy(el, false); say(el, NG, false); return; }
    ls.set('reg', null); await ixPut(K, '');   // 一覧に残っても、名前のない記録は出さない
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
        + '<div class="hy-fix"><p class="hy-msg" role="alert"></p><button type="button" class="hy-go">このメンバーで<wbr>確定する</button></div><p class="hy-note">1人が確定します。ほかの人は、次に出るQRで入ります。</p></form><h2>これまでの記録</h2><div id="hy-list"></div>';
      const f = $('hy-new');
      nmKeys(f);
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

  // 一覧と、記録の中身を読む。完了した記録は端末に覚えてあるので、3日より前のものは読み直さない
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
    await Promise.all(ks.filter(k => !DS[k] || ago(k) <= 3 || state(conf(C, k), DS[k]) !== 'owari').map(async k => {
      const rc = conf(C, k), d = await SETTEI.get(rc);
      if (d) { DS[k] = d; keep(k, rc, d); } else if (!DS[k]) DS[k] = null;
      draw();
    }));
    const ns = [...new Set(ks.flatMap(k => DS[k] ? names(DS[k], info(k).mode) : []))];
    if (ns.length) { ls.set('names', ns.slice(0, 12)); past(); }   // 一覧の記録の名前だけにする（直した名前の、直す前の形を残さない）
  }
  // 記録1つの順位。計算はトップのページ（index.html の prelimStats）を、その記録の中身で使う（k のないトップでは、ほかに使っていない変数）
  function ranks(rc, d) {
    CFG = rc; MODE = rc.mode; OKA = (rc.return - rc.start) * MODE / 100; PRELIM = []; FINALS = []; LOCKED = []; KUMI0 = null; KATA = null;
    useData(d);
    const n = cols().length, r = { n, rk: n ? prelimStats().map(x => ({ rank: x.rank, name: dn(x.p), pt: fpt(x.total), neg: x.total < 0 })) : [] };
    CFG = null; DATA = null; ROSTER = {}; DATA_ST = 'wait';
    return r;
  }
  const rows = r => r.rk.map(x => '<span class="hy-r' + (x.rank === 1 ? ' c1' : '') + '"><b>' + x.rank + '</b><span>' + esc(x.name) + '</span><i' + (x.neg ? ' class="neg"' : '') + '>' + esc(x.pt) + '</i></span>').join('');
  function draw() {
    if (!LIST) return;   // 元に戻した後の、読み直しを待つ間
    const now = [], old = [];
    LIST.slice(0, MAX).forEach(k => {
      const i = info(k), d = DS[k], rc = conf(C, k), st = d ? state(rc, d) : d === null ? 'ng' : 'yomi', day = i.md + '（' + i.w + '）';
      if (st === 'nai' || (st === 'mae' && ago(k) > 1) || (st === 'yomi' && ago(k) <= 1)) return;   // やめた記録・始めないまま日がたった記録と、どちらの欄に出すか分からない間は出さない
      const r = d ? ranks(rc, d) : { n: 0, rk: [] };
      if ((st === 'mae' || st === 'naka') && ago(k) <= 1) {
        now.push('<a class="hy-live" href="' + esc(st === 'mae' ? url('', k) + '#qr' : url('score/', k)) + '"><span class="big">' + i.mode + '人麻雀の続きを開く →</span><span>' + day + ' ' + i.time + 'から・' + (st === 'mae' ? 'ルールを決める前' : r.n ? r.n + '半荘まで入力済み' : 'まだ点数なし') + '</span><span>' + names(d, i.mode).map(esc).join('・') + '</span></a>');
        return;
      }
      old.push('<a class="hy-rec" href="' + esc(url('', k)) + '"><span class="hy-rh"><b>' + day + '</b><span>' + i.mode + '人麻雀' + (r.n ? '・' + r.n + '半荘' : '') + (st === 'naka' ? '（途中）' : '') + '</span></span>' + (st === 'yomi' ? '<span class="hy-note">読み込んでいます…</span>' : st === 'ng' ? '<span class="hy-note">読めませんでした（通信）。</span>' : rows(r) || '<span class="hy-note">点数が入っていません。</span>') + '</a>');
    });
    const el = $('hy-now'), h = now.length ? '<h2>続いている記録</h2>' + now.join('') : '', more = LIST.length - MAX;
    // 名前を打っている間に上の欄が出たときは、打っている欄が動かないように、増えた分だけ画面を送る
    if (el.dataset.v !== h) { const a = document.activeElement, t = a && a.closest && a.closest('#hy-new') ? a.getBoundingClientRect().top : null; el.dataset.v = h; el.innerHTML = h; if (t !== null) scrollBy({ top: a.getBoundingClientRect().top - t, behavior: 'instant' }); }
    const l = (old.join('') || '<p class="hy-note">完了した記録が、ここに残ります。</p>') + (more > 0 ? '<button type="button" class="hy-b hy-more">もっと見る（あと' + more + '件）</button>' : '')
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
      END.querySelector('button').addEventListener('click', finish);
      INN = document.createElement('details'); INN.id = 'hy-in'; INN.className = 'hy-d';
      INN.innerHTML = '<summary>QRを出す・名前を直す</summary><div><p class="hy-p">スマホのカメラで読むと、この記録に入れます。</p>' + qrHtml + '<div id="hy-nmb"></div></div>';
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
  }
  function nmForm() {
    const el = INN.querySelector('#hy-nmb');
    el.innerHTML = '<p class="hy-lab">名前</p>' + nmIn(names(DATA, CFG.mode)) + '<p class="hy-msg" role="status"></p><button type="button" class="hy-b">この名前にする</button>';
    nmKeys(el);
    el.querySelector('button').addEventListener('click', async () => { const d = await rename(CFG, el); if (d) { render(d); say(el, '✓ 名前を直しました。', true); } });
  }
  async function finish() {
    const rk = prelimStats(), w = rk.filter(x => x.rank === 1), k = SETTEI.chip(CFG, ROSTER), n = cols().length;
    const ask = [n + '半荘で終わりにして、本日の結果を出します。', '・いまの1位 ' + w.map(x => dn(x.p)).join('・') + ' ' + fpt(w[0].total), EDITING && !untouched() ? '【注意】' + $('qround').value + '半荘目に、まだ送っていない点数があります。' : '', k.on && !k.end ? '【注意】チップの枚数が、まだ入っていません。' : '', SETTEI.hasu(ROSTER) === 2 ? '・合計は、五捨六入して出します。' : '', '後で、続きに戻すこともできます。よいですか？'].filter(Boolean).join('\n');
    if (!confirm(ask)) return;
    busy(END, true); say(END, '結果を出しています…', true);
    const j = await SETTEI.post(CFG, { action: 'lock', rounds: seq(CFG.prelim).map(i => String(i + 1)), on: true });
    if (!good(j)) { busy(END, false); say(END, NG, false); return; }
    keep(K, CFG, j.data);
    if (!await ixPut(K, K)) ls.set('reg', K);   // 一覧にまだなければ（作った端末が閉じたときなど）、ここで置く
    go(url('', K));
  }

  // ---- 結果のページに足す欄（index.html の render のたびに呼ぶ） ----
  let FIN = null;
  function kekka(c, d) {
    keep(K, c, d);
    if (FIN) return;
    FIN = document.createElement('div'); FIN.id = 'hy-fin';
    FIN.innerHTML = '<button type="button" class="hy-go">この結果を送る</button><p class="hy-note hy-sent" role="status"></p><details class="hy-d"><summary>この記録を直す・消す</summary><div>'
      + '<p class="hy-p">点数・名前・ルールを直すときは、点数の入力に戻します。直したら、もう一度「完了」を押してください。</p><button type="button" class="hy-b hy-re">点数の入力に戻す</button>'
      + '<p class="hy-p">一覧から消した記録は、トップの一番下から元に戻せます。</p><button type="button" class="hy-b hy-del">一覧から消す</button><p class="hy-msg" role="alert"></p></div></details>';
    $('main').appendChild(FIN);
    const on = (s, f) => FIN.querySelector(s).addEventListener('click', f), i = info(K);
    on('.hy-go', async () => {
      const t = C.title + ' ' + i.md + 'の結果', rk = prelimStats();
      FIN.querySelector('.hy-sent').textContent = await share(t, t + '（' + i.mode + '人麻雀・' + cols().length + '半荘）\n' + rk.map(x => x.rank + '位 ' + dn(x.p) + ' ' + fpt(x.total)).join('\n'), okuru());
    });
    on('.hy-re', async () => {
      if (!confirm('点数の入力に戻します。' + i.mode + '人全員の画面が、点数の入力に変わります。よいですか？')) return;
      busy(FIN, true); say(FIN, '戻しています…', true);
      const j = await SETTEI.post(c, { action: 'lock', rounds: seq(c.prelim).map(x => String(x + 1)), on: false });
      if (!good(j)) { busy(FIN, false); say(FIN, NG, false); return; }
      ls.set('r:' + K, null); go(url('score/', K));
    });
    on('.hy-del', async () => {
      if (!confirm('この記録を、トップの一覧から消します。よいですか？')) return;
      busy(FIN, true); say(FIN, '消しています…', true);
      if (!await ixPut(K, K + ' x')) { busy(FIN, false); say(FIN, NG, false); return; }
      go(url(''));
    });
  }
  // 結果のページが受け口を読み直したとき。続きに戻っていたら、点数入力へ移って true
  function still(c, d) {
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
:is(.hy-go,.hy-b,.hy-live,.hy-rec,.hy-chips button):focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.hy-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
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
.hy-mem{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,7.5em),1fr));gap:4px 12px;margin:0;padding:0;list-style:none;font-size:1.25rem;font-weight:700;line-height:1.5;overflow-wrap:anywhere}
.hy-w{margin:12px 0 0;padding-top:12px;border-top:1px solid var(--line)}
.hy-live{display:block;margin:0 0 10px;padding:14px 16px;border-radius:12px;background:var(--accent);color:var(--accent-fg);text-decoration:none}
.hy-live span{display:block;font-size:1.0625rem;line-height:1.55}.hy-live .big{font-size:1.375rem;font-weight:700;line-height:1.4}
.hy-rec{display:block;margin:0 0 10px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--fg);text-decoration:none}
.hy-rh{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 10px;margin-bottom:4px;font-size:1rem;line-height:1.55}.hy-rh b{font-size:1.125rem}
.hy-r{display:grid;grid-template-columns:1.7em minmax(0,1fr) auto;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--line);font-size:1.25rem;line-height:1.4}
.hy-r b{display:grid;place-items:center;height:1.6em;border:1px solid var(--field);border-radius:6px;font-size:1.0625rem}
.hy-r.c1 b{border-color:var(--accent);background:var(--accent);color:var(--accent-fg)}
.hy-r>span{overflow-wrap:anywhere}.hy-r i{font-style:normal;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.hy-r i.neg{color:var(--ng)}
html .hy-d.hy-d{margin:14px 0;padding:0;border:1px solid var(--line);border-radius:12px;background:var(--card)}
html .hy-d.hy-d>summary{min-height:52px;margin:0;padding:8px 12px;font-size:1.0625rem;cursor:pointer}.hy-d>div{padding:0 14px 14px}
.hy-g{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:1.0625rem;line-height:1.5}.hy-g .hy-b{margin:0}.hy-d .hy-w .hy-note{margin:0}
#entry :is(#hy-end,#hy-stop){margin:14px 0}:is(#hy-end,#hy-stop) .hy-lab{margin-top:0}
#hy-stop .hy-b{margin-top:0}
/* 完了は1日に1回だけ。何度も押す「送信する」と見分けがつくように、白地にする */
#hy-end .hy-go{margin-top:0;border:2px solid var(--accent);background:#fff;color:var(--accent)}
#hy-fin{margin-top:20px}
@media (max-width:319px){.hy-box{padding:12px 10px}.hy-fix{margin:0 -10px;padding:14px 10px 10px}.hy-2{grid-template-columns:1fr;gap:0}html .hy-seg label{font-size:1.0625rem;gap:4px}}` }));

  return { K, conf, doc, top, leave, still, score, kekka };
})();
