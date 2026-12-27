// Halu杯 普段の回（3麻・4麻）点数の受け口（Google Apps Script ウェブアプリ）
// 第20回の受け口（halu-cup リポの gas/）とは別のプロジェクト。配置手順は kai/gas/README.md を見る。
// ドライブは使わない。スクリプト プロパティ（このスクリプト専用の保存領域）に、回（kai）ごとの JSON を持つ:
//   S_<kai>_<半荘> = {"<卓>": {p:['P3','P7','P1'], raw:[41000,35000,29000], ts:'…'}}   p と raw は席の順（東＝起家から）
//   R_<kai> = {"P1": "名前", …}   名簿。名前はここにだけ置く（公開リポにはファイルとして置かない）
//   U_<kai> = その回の最終更新の時刻（JST）
//   B_<kai> = {"P3": "YYYY-MM-DD", …}   生年月日（予選の同点は年齢が上の方が上位。同点のときだけ幹部用ページで入れる。2026-11-01）
//     生年月日そのものは GET でも返事でも返さない。返すのは入れた人どうしの年上からの順 agerank（1 が最年長・同じ日は同じ数）だけ
//   A_<kai> = 締め切った後の agerank（エディタの closeBirth で生年月日を消したとき。順位が元に戻らないように固定する）
//   K_<kai> = {"P3": {choice:'yes', ts:'…'}, …}   打ち上げの出欠（yes＝参加・no＝不参加。参加者ページで本人が答える。第20回の PARTY を P番号で持つ形。2026-11-01）
//   L_<kai> = {seats:['P3','P7','P1'], kyoku:5, honba:1, kyotaku:2, raw:[41000,35000,27000], end:false, ts:'…'}   決勝最終実況（決勝の最後の半荘。運営用ページで運営が局ごとに入れる。2026-11-02。2026-11-19 までは対戦表のページで入れた）
//     seats と raw は席の順（東1局の東＝起家から）。kyoku は東1局が 0。end は終局。点数ではないので最終更新（U_）は動かさない
//   T_<kai> = [{from:'15:00', min:-10, ts:'…'}, …]   当日の時刻ずらし（運営用ページで送る。2026-11-15。2026-11-19 までは幹部用ページ）。大会設定の schedule の時刻が from 以上の行に min 分を足す。
//     何度でも足せて、全部が重なって効く。reset で全部消す。点数ではないので最終更新（U_）は動かさない
//   X_<kai> = ['1', '2', 'F1']   運営用ページで確定した半荘（2026-11-15。2026-11-19 までは幹部用ページ）。この半荘への score と clear は error:'locked' で断る。
//     大会設定の locked（push で入れる確定）とは別の置き場。ページは両方を確定として扱うが、受け口が断るのはこちらだけ。点数ではないので最終更新（U_）は動かさない
//   N_<kai> = {n4:'0482', date:'2026-12-18', ts:'…', log:[{n4:'1234', date:'…', ts:'…'}, …]}   くじの番号（ナンバーズ4の当せん番号。運営用ページで運営が入れる。2026-11-15。2026-11-19 までは幹部用ページ）。
//     date は抽せんの日。その日の18:00（JST）より前は error:'early' で断る（型を作り直せるのは18:00まで＝kumiawase.py の KUJI_CUT と同じ）。
//     直すと前の番号を log に残す（直した時刻を対戦表に出すため。直近 KUJI_LOG_MAX 件）。n4 '' は取り消し。点数ではないので最終更新（U_）は動かさない
//   LOG = 送信履歴の直近 LOG_MAX 件（1件＝'MMDDHHmmss|kai|操作|半荘|卓'）
//   Q = {t, n, s, m}   1日の読み書きの、およその回数（下の kazu_。2026-12-27）。GET でも返事でも返さない
// 回を替えても消す作業は要らない（kai が違えば置き場が別）。古い回を消すのはエディタの purgeKai。
//
// 受け口（URL は1つ。キーなし＝第20回と同じ。範囲だけ検査し、送信履歴に時刻を残す）:
//   GET  ?kai=<kai>                                          … その回の点数・名簿・最終更新・年上からの順・打ち上げの出欠・決勝最終実況・時刻ずらし・確定・くじの番号
//   POST {action:'score', kai, round, table, p:[…], raw:[…]} … 1卓ぶん（3人か4人）。同じ卓は上書き
//   POST {action:'clear', kai, round, table}                 … 1卓ぶんを消す
//   POST {action:'roster', kai, names:{P1:'名前', …}}        … 名簿（渡したキーだけ直す。'' で消す）
//   POST {action:'birth', kai, player:'P3', date:'YYYY-MM-DD'|''} … 生年月日（'' で消す。締め切った回は error:'closed'）
//   POST {action:'uchiage', kai, player:'P3', choice:'yes'|'no'|''} … 打ち上げの出欠（同じ人は上書き。'' で消す）
//   POST {action:'live', kai, live:{seats:[…], kyoku, honba, kyotaku, raw:[…], end}|null} … 決勝最終実況（上書き。null で消す）
//   POST {action:'shift', kai, from:'HH:MM', min:N}          … 当日の時刻ずらしを1つ足す（N は −SHIFT_MIN_MAX〜SHIFT_MIN_MAX の0でない整数・分。SHIFT_MAX 件まで）
//   POST {action:'shift', kai, reset:true}                   … 当日の時刻ずらしを全部消す
//   POST {action:'lock', kai, rounds:['1', …], on:true|false} … 半荘の確定を付ける（true）・外す（false）
//   POST {action:'kuji', kai, date:'YYYY-MM-DD', n4:'0482'|''} … くじの番号（全角の数字は半角にする。'' で取り消し。同じ番号を送り直しても変えない）
//   round は予選 '1'〜'20'・決勝 'F1'〜'F9'、table は 1〜TABLE_MAX。
//   返事は {ok:true, data:{kai, rounds, roster, updated, agerank, uchiage, live, shift, locked, kuji}} か {ok:false, error:'…'}。GET の返事には ver（VER）も付く。
//   同じ半荘のほかの卓に入っている人を送ると error:'dup'（players に該当者）で断る（卓の取り違え）。確定した半荘（X_）への score・clear は error:'locked'（data 付き）で断る

const KAI_RE = /^[0-9A-Za-z-]{1,24}$/;   // '_' は置き場の名前の区切りに使うので入れない
const ROUND_RE = /^([1-9]|1[0-9]|20|F[1-9])$/;
const PLAYER_RE = /^P([1-9]|[1-9][0-9])$/;
const TABLE_MAX = 40;
const RAW_MIN = -200000, RAW_MAX = 999900;   // 第20回と同じ（トビ終了なし・箱下あり）
const NAME_MAX = 20;
const LOG_MAX = 100;
const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const SHIFT_MAX = 20, SHIFT_MIN_MAX = 180;   // 当日の時刻ずらしは20件まで・1件で前後180分まで
const KUJI_LOG_MAX = 10;
const VER = '2026-12-27';   // この版の日付。GET の返事に入る（デプロイが済んだかを見るため）。受け口の動きを直したら上げる（エディタの関数だけの直しでは上げない。貼って保存すれば効き、デプロイが要らないため）

// スクリプト プロパティは1日の読み書きの回数に上限がある（無料アカウントは1日5万回）。
// 1回の実行では getProperties() を1回だけ呼んで写し（SNAP）を作り、読むのはそこから（第20回 2026-10-24 の学び）。
// 書くときは本物に書いて、写しも同じに直す。写しを作るのは GET の頭と、POST でロックを取った後だけ
let SNAP = null, OPS = 0;   // OPS＝この実行で読み書きした回数（kazu_ が数えに足す）
function snap_() { OPS++; SNAP = PropertiesService.getScriptProperties().getProperties(); }
function get_(k) { return Object.prototype.hasOwnProperty.call(SNAP, k) ? SNAP[k] : null; }
function json_(k, dflt) {
  try { const v = JSON.parse(get_(k) || 'null'); return v === null ? dflt : v; } catch (e) { return dflt; }
}
function set_(k, v) { OPS++; PropertiesService.getScriptProperties().setProperty(k, v); SNAP[k] = String(v); }
function del_(k) { OPS++; PropertiesService.getScriptProperties().deleteProperty(k); delete SNAP[k]; }

// 1日の読み書きの回数を数え、上限の半分を過ぎたら、持ち主（ウェブアプリを実行しているアカウント）にメールで知らせる（主催 2026-12-27「１日の上限の半分を過ぎたら教えて」）。
// 数えは CacheService に置く（1日の上限の表に無いので、数えるために上限を使わない）。早く消えることがあるので、KAZU_HOZON 回ごとに置き場の Q にも残す。同時に来た分は数え落とすことがある＝およその数。
//   Q = {t: 数え始め（ミリ秒）, n: 回数, s: 置き場に残したときの回数, m: 知らせたら 1}。上限は、はじめの使用から24時間で戻る（公式）ので、24時間たったら数え直す
// 数えられなくても・メールを送れなくても、点数の受け付けは止めない（送れなければ、次の読み書きのときに、もう一度送る）
const DAY_MAX = 50000;   // 無料の Google アカウントの、1日の読み書きの上限。Google Workspace にしたら 500000 に直す
const KAZU_HOZON = 1000;
function kazuNow_() {
  let q = null;
  try { q = JSON.parse(CacheService.getScriptCache().get('Q') || get_('Q') || 'null'); } catch (e) {}
  return q && Date.now() - q.t < 864e5 ? q : { t: Date.now(), n: 0, s: 0, m: 0 };
}
function kazu_() {
  try {
    const q = kazuNow_(), m = q.m;
    q.n += OPS;
    if (!m && q.n >= DAY_MAX / 2) { try { mail_(q, false); q.m = 1; } catch (e) {} }
    if (q.m !== m || q.n - q.s >= KAZU_HOZON) { q.s = ++q.n; set_('Q', JSON.stringify(q)); }
    CacheService.getScriptCache().put('Q', JSON.stringify(q), 21600);   // 6時間（置ける一番長い時間）
  } catch (e) {}
  OPS = 0;
}
function mail_(q, shiken) {
  const f = function (n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); };
  const h = function (t) { return Utilities.formatDate(new Date(t), 'Asia/Tokyo', 'M月d日 HH:mm'); };
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), (shiken ? '【試し】' : '') + '点数の読み書きが、1日の上限の半分を過ぎました（Halu雀・Halu杯）', [
    (shiken ? 'これは試しのメールです。半分を過ぎたときは、次の文が届きます。\n\n' : '') + '点数の読み書きが、1日の上限の半分を過ぎました。',
    '',
    'いまの回数: 約' + f(q.n) + '回（上限は' + f(DAY_MAX) + '回）',
    '数え始め: ' + h(q.t),
    '回数が戻る目安: ' + h(q.t + 864e5),
    '',
    '上限を超えると、回数が戻るまで、Halu雀もHalu杯も点数を読み書きできません。',
    'この知らせは、24時間に1回だけ届きます。',
    '',
    '何日も届くときは、Google Workspace（1日500,000回）と、応援の欄の表示を考える時期です。'
  ].join('\n'));
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function now_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm:ss');
}

// その回の全部（点数は半荘ごと、名簿、最終更新）
function data_(kai) {
  const pre = 'S_' + kai + '_', rounds = {};
  Object.keys(SNAP).forEach(function (k) {
    if (k.indexOf(pre) !== 0) return;
    const r = k.slice(pre.length);
    if (ROUND_RE.test(r)) rounds[r] = json_(k, {});
  });
  return { kai: kai, rounds: rounds, roster: json_('R_' + kai, {}), updated: get_('U_' + kai), agerank: ageRankOut_(kai), uchiage: json_('K_' + kai, {}), live: json_('L_' + kai, null),
    shift: json_('T_' + kai, []), locked: json_('X_' + kai, []), kuji: json_('N_' + kai, null) };
}

// 入れた人どうしの年上からの順。早く生まれた人ほど小さい数（1 が最年長）。同じ日は同じ数（第20回と同じ）
function ageRank_(birth) {
  const keys = Object.keys(birth), r = {};
  keys.forEach(function (p) { r[p] = 1 + keys.filter(function (q) { return birth[q] < birth[p]; }).length; });
  return r;
}
// 返す agerank。締め切った回（A_ がある）は、消す前の順を返し続ける
function ageRankOut_(kai) {
  return get_('A_' + kai) !== null ? json_('A_' + kai, {}) : ageRank_(json_('B_' + kai, {}));
}
// 'YYYY-MM-DD' で、実在する日付
function realDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
// 実在する日付で、1900-01-01〜今日（JST）
function validBirth_(s) {
  return realDate_(s) && s >= '1900-01-01' && s <= now_().slice(0, 10);
}
// 半荘の並びの順（予選の '1'〜'20' の後に決勝の 'F1'〜'F9'）
function roundKey_(r) { return r.charAt(0) === 'F' ? 100 + Number(r.slice(1)) : Number(r); }

function log_(kai, act, round, table) {
  const log = json_('LOG', []);
  log.push(now_().slice(5).replace(/[-: ]/g, '') + '|' + kai + '|' + act + '|' + (round || '') + '|' + (table || ''));
  set_('LOG', JSON.stringify(log.slice(-LOG_MAX)));
}

// 書き込みはロックの中で。半荘の終わりに全卓の送信が重なっても待てるよう30秒（第20回と同じ）
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out_({ ok: false, error: 'busy' });
  try {
    snap_();
    return fn();
  } finally {
    kazu_();
    SNAP = null;
    lock.releaseLock();
  }
}

// 読み取り: GET（誰でも）
function doGet(e) {
  const kai = String((e && e.parameter && e.parameter.kai) || '');
  if (!KAI_RE.test(kai)) return out_({ ok: false, error: 'kai' });
  snap_();
  try {
    return out_({ ok: true, data: data_(kai), ver: VER });
  } finally {
    kazu_();
    SNAP = null;
  }
}

// 書き込み: POST（本文は JSON。ページは Content-Type を付けずに送る＝事前確認の要らない送り方）
function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'bad_json' }); }
  if (!b || typeof b !== 'object') return out_({ ok: false, error: 'bad_json' });
  const kai = String(b.kai || '');
  if (!KAI_RE.test(kai)) return out_({ ok: false, error: 'kai' });
  if (b.action === 'roster') return roster_(kai, b.names);
  if (b.action === 'birth') return birth_(kai, b.player, b.date);
  if (b.action === 'uchiage') return uchiage_(kai, b.player, b.choice);
  if (b.action === 'live') return live_(kai, b.live);
  if (b.action === 'shift') return shift_(kai, b);
  if (b.action === 'lock') return lock_(kai, b.rounds, b.on);
  if (b.action === 'kuji') return kuji_(kai, b.date, b.n4);
  if (b.action !== 'score' && b.action !== 'clear') return out_({ ok: false, error: 'action' });

  const round = String(b.round || ''), table = Number(b.table);
  if (!ROUND_RE.test(round)) return out_({ ok: false, error: 'round' });
  if (!Number.isInteger(table) || table < 1 || table > TABLE_MAX) return out_({ ok: false, error: 'table' });
  let p = null, raw = null;
  if (b.action === 'score') {
    if (!Array.isArray(b.p) || (b.p.length !== 3 && b.p.length !== 4)) return out_({ ok: false, error: 'player' });
    p = b.p.map(String);
    const seen = {};
    for (let i = 0; i < p.length; i++) {
      if (!PLAYER_RE.test(p[i]) || seen[p[i]]) return out_({ ok: false, error: 'player' });
      seen[p[i]] = true;
    }
    if (!Array.isArray(b.raw) || b.raw.length !== p.length) return out_({ ok: false, error: 'score' });
    raw = b.raw.map(Number);
    if (raw.some(function (v) { return !Number.isInteger(v) || v % 100 !== 0 || v < RAW_MIN || v > RAW_MAX; })) return out_({ ok: false, error: 'score' });
  }

  return withLock_(function () {
    if (json_('X_' + kai, []).indexOf(round) >= 0) return out_({ ok: false, error: 'locked', data: data_(kai) });
    const key = 'S_' + kai + '_' + round, t = String(table);
    const cur = json_(key, {});
    if (b.action === 'score') {
      const dup = p.filter(function (x) {
        return Object.keys(cur).some(function (k) { return k !== t && cur[k] && Array.isArray(cur[k].p) && cur[k].p.indexOf(x) >= 0; });
      });
      if (dup.length) return out_({ ok: false, error: 'dup', players: dup, data: data_(kai) });
      cur[t] = { p: p, raw: raw, ts: now_() };
    } else {
      delete cur[t];
    }
    if (Object.keys(cur).length) set_(key, JSON.stringify(cur)); else if (get_(key) !== null) del_(key);
    set_('U_' + kai, now_());
    log_(kai, b.action, round, t);
    return out_({ ok: true, data: data_(kai) });
  });
}

// 名簿。names = {P1:'名前', …}。渡したキーだけ直し、'' は消す
function roster_(kai, names) {
  if (!names || typeof names !== 'object' || Array.isArray(names)) return out_({ ok: false, error: 'names' });
  const keys = Object.keys(names);
  if (!keys.length || keys.some(function (k) { return !PLAYER_RE.test(k); })) return out_({ ok: false, error: 'player' });
  const vals = {};
  for (let i = 0; i < keys.length; i++) {
    const v = String(names[keys[i]] === null || names[keys[i]] === undefined ? '' : names[keys[i]]).trim();
    if (v.length > NAME_MAX || /[\u0000-\u001f<>]/.test(v)) return out_({ ok: false, error: 'name' });
    vals[keys[i]] = v;
  }
  return withLock_(function () {
    const r = json_('R_' + kai, {});
    keys.forEach(function (k) { if (vals[k]) r[k] = vals[k]; else delete r[k]; });
    if (Object.keys(r).length) set_('R_' + kai, JSON.stringify(r)); else if (get_('R_' + kai) !== null) del_('R_' + kai);
    set_('U_' + kai, now_());
    log_(kai, 'roster', '', String(keys.length));
    return out_({ ok: true, data: data_(kai) });
  });
}

// 生年月日（同点のときだけ幹部用ページで入れる）。date '' で消す。返事の data には agerank だけが入る（生年月日は返さない）
function birth_(kai, player, date) {
  player = String(player || ''); date = String(date || '');
  if (!PLAYER_RE.test(player)) return out_({ ok: false, error: 'player' });
  if (date && !validBirth_(date)) return out_({ ok: false, error: 'date' });
  return withLock_(function () {
    if (get_('A_' + kai) !== null) return out_({ ok: false, error: 'closed' });
    const b = json_('B_' + kai, {});
    if (date) b[player] = date; else delete b[player];
    if (Object.keys(b).length) set_('B_' + kai, JSON.stringify(b)); else if (get_('B_' + kai) !== null) del_('B_' + kai);
    set_('U_' + kai, now_());
    log_(kai, 'birth', '', player);
    return out_({ ok: true, data: data_(kai) });
  });
}

// 打ち上げの出欠（参加者ページで本人が答える）。choice 'yes'＝参加・'no'＝不参加・'' で消す。点数ではないので、最終更新（U_）は動かさない
function uchiage_(kai, player, choice) {
  player = String(player || ''); choice = String(choice || '');
  if (!PLAYER_RE.test(player)) return out_({ ok: false, error: 'player' });
  if (choice !== 'yes' && choice !== 'no' && choice !== '') return out_({ ok: false, error: 'choice' });
  return withLock_(function () {
    const u = json_('K_' + kai, {});
    if (choice) u[player] = { choice: choice, ts: now_() }; else delete u[player];
    if (Object.keys(u).length) set_('K_' + kai, JSON.stringify(u)); else if (get_('K_' + kai) !== null) del_('K_' + kai);
    log_(kai, 'uchiage', '', player);
    return out_({ ok: true, data: data_(kai) });
  });
}

// 決勝最終実況（運営用ページで運営が局ごとに入れる）。v = {seats, kyoku, honba, kyotaku, raw, end}。null で消す。点数ではないので、最終更新（U_）は動かさない
function live_(kai, v) {
  let o = null;
  if (v !== null) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out_({ ok: false, error: 'live' });
    if (!Array.isArray(v.seats) || (v.seats.length !== 3 && v.seats.length !== 4)) return out_({ ok: false, error: 'player' });
    const seats = v.seats.map(String);
    if (seats.some(function (p, i) { return !PLAYER_RE.test(p) || seats.indexOf(p) !== i; })) return out_({ ok: false, error: 'player' });
    if (!Array.isArray(v.raw) || v.raw.length !== seats.length) return out_({ ok: false, error: 'score' });
    const raw = v.raw.map(Number);
    if (raw.some(function (x) { return !Number.isInteger(x) || x % 100 !== 0 || x < RAW_MIN || x > RAW_MAX; })) return out_({ ok: false, error: 'score' });
    // 局は東南の8局まで（3麻は6局）。本場と供託は99本まで
    if (!Number.isInteger(v.kyoku) || v.kyoku < 0 || v.kyoku > 7) return out_({ ok: false, error: 'live' });
    if ([v.honba, v.kyotaku].some(function (x) { return !Number.isInteger(x) || x < 0 || x > 99; })) return out_({ ok: false, error: 'live' });
    o = { seats: seats, kyoku: v.kyoku, honba: v.honba, kyotaku: v.kyotaku, raw: raw, end: v.end === true };
  }
  return withLock_(function () {
    if (o) { o.ts = now_(); set_('L_' + kai, JSON.stringify(o)); } else if (get_('L_' + kai) !== null) del_('L_' + kai);
    log_(kai, 'live', '', o ? String(o.kyoku) : '');
    return out_({ ok: true, data: data_(kai) });
  });
}

// 当日の時刻ずらし（運営用ページで送る）。b = {from:'HH:MM', min:N} で1つ足す・{reset:true} で全部消す。点数ではないので、最終更新（U_）は動かさない
function shift_(kai, b) {
  let o = null;
  if (b.reset !== true) {
    const from = String(b.from || ''), min = b.min;
    if (!TIME_RE.test(from)) return out_({ ok: false, error: 'from' });
    if (!Number.isInteger(min) || min === 0 || Math.abs(min) > SHIFT_MIN_MAX) return out_({ ok: false, error: 'min' });
    o = { from: from, min: min };
  }
  return withLock_(function () {
    const s = json_('T_' + kai, []);
    if (o) {
      if (s.length >= SHIFT_MAX) return out_({ ok: false, error: 'full', data: data_(kai) });
      o.ts = now_();
      s.push(o);
      set_('T_' + kai, JSON.stringify(s));
    } else if (get_('T_' + kai) !== null) del_('T_' + kai);
    log_(kai, 'shift', '', o ? o.from + (o.min > 0 ? '+' : '') + o.min : 'reset');
    return out_({ ok: true, data: data_(kai) });
  });
}

// 半荘の確定（運営用ページで付ける・外す）。rounds = ['1', 'F1', …]、on は true で付ける・false で外す。確定した半荘への score と clear は doPost が断る。点数ではないので、最終更新（U_）は動かさない
function lock_(kai, rounds, on) {
  if (!Array.isArray(rounds) || !rounds.length || rounds.length > 30) return out_({ ok: false, error: 'round' });
  const rs = rounds.map(String);
  if (rs.some(function (r) { return !ROUND_RE.test(r); })) return out_({ ok: false, error: 'round' });
  if (on !== true && on !== false) return out_({ ok: false, error: 'on' });
  return withLock_(function () {
    const cur = json_('X_' + kai, []).map(String).filter(function (r) { return ROUND_RE.test(r); });
    const next = (on ? cur.concat(rs) : cur.filter(function (r) { return rs.indexOf(r) < 0; }))
      .filter(function (r, i, a) { return a.indexOf(r) === i; })
      .sort(function (x, y) { return roundKey_(x) - roundKey_(y); });
    if (next.length) set_('X_' + kai, JSON.stringify(next)); else if (get_('X_' + kai) !== null) del_('X_' + kai);
    log_(kai, on ? 'lock' : 'unlock', rs.join(','), '');
    return out_({ ok: true, data: data_(kai) });
  });
}

// くじの番号（ナンバーズ4の当せん番号。運営用ページで運営が入れる）。date は抽せんの日（大会設定の kuji）、n4 は4桁（全角の数字は半角に）。'' で取り消し。
// 抽せんの日の18:00（JST）より前は断る。直すと前の番号を log に残す。同じ番号を送り直しても変えない。点数ではないので、最終更新（U_）は動かさない
function kuji_(kai, date, n4) {
  date = String(date || '');
  n4 = String(n4 === null || n4 === undefined ? '' : n4).trim()
    .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
  if (!realDate_(date) || date < '2020-01-01') return out_({ ok: false, error: 'date' });
  if (n4 !== '' && !/^[0-9]{4}$/.test(n4)) return out_({ ok: false, error: 'n4' });
  if (now_() < date + ' 18:00:00') return out_({ ok: false, error: 'early' });
  return withLock_(function () {
    const cur = json_('N_' + kai, null);
    if (cur ? cur.n4 === n4 && cur.date === date : n4 === '') return out_({ ok: true, data: data_(kai) });   // 同じ番号の送り直しと、まだ無いときの取り消しは何もしない
    const log = cur && Array.isArray(cur.log) ? cur.log : [];
    if (cur) log.push({ n4: cur.n4, date: cur.date, ts: cur.ts });
    set_('N_' + kai, JSON.stringify({ n4: n4, date: date, ts: now_(), log: log.slice(-KUJI_LOG_MAX) }));
    log_(kai, 'kuji', '', n4 || 'clear');
    return out_({ ok: true, data: data_(kai) });
  });
}

// ---- ここから下はエディタで動かす（受け口からは呼べない） ----

// 試しのメールを1通、自分に送る。メールの送信と、自分のメールアドレスの参照の許可は、これを動かしたときに聞かれる＝新しいバージョンをデプロイする前に、1回動かす
function testMail() {
  snap_();
  try { mail_(kazuNow_(), true); } finally { SNAP = null; }
  Logger.log('試しのメールを送りました。自分の受信トレイを見てください');
}

// 置いてある回の一覧（点数の卓数・名簿の人数・最終更新）と、保存領域の使用量・1日の読み書きの回数をログに出す
function listKai() {
  snap_();
  try {
    const kais = {};
    Object.keys(SNAP).forEach(function (k) {
      const m = /^([SRUBAKLTXN])_([0-9A-Za-z-]+)(?:_(.+))?$/.exec(k);
      if (!m) return;
      const o = kais[m[2]] || (kais[m[2]] = { tables: 0, names: 0, births: 0, uchiage: 0, closed: false, live: false, shift: 0, locked: [], kuji: '', updated: '' });
      if (m[1] === 'T') o.shift = json_(k, []).length;
      if (m[1] === 'X') o.locked = json_(k, []);
      if (m[1] === 'N') o.kuji = (json_(k, null) || {}).n4 || '';
      if (m[1] === 'S') o.tables += Object.keys(json_(k, {})).length;
      if (m[1] === 'R') o.names = Object.keys(json_(k, {})).length;
      if (m[1] === 'B') o.births = Object.keys(json_(k, {})).length;
      if (m[1] === 'K') o.uchiage = Object.keys(json_(k, {})).length;
      if (m[1] === 'A') o.closed = true;
      if (m[1] === 'L') o.live = true;
      if (m[1] === 'U') o.updated = get_(k);
    });
    Logger.log(JSON.stringify(kais, null, 1));
    Logger.log('保存領域の使用: 約' + Math.round(JSON.stringify(SNAP).length / 1024) + 'KB / 500KB');
    Logger.log('1日の読み書き: 約' + kazuNow_().n + '回 / ' + DAY_MAX + '回');
  } finally {
    SNAP = null;
  }
}

// PURGE に回の名前を入れて動かすと、その回の点数・名簿・生年月日・打ち上げの出欠・決勝最終実況・時刻ずらし・確定・くじの番号・最終更新を消す（終わったら '' に戻す）
const PURGE = '';
function purgeKai() {
  if (!KAI_RE.test(PURGE)) { Logger.log('PURGE に回の名前を入れてください'); return; }
  const props = PropertiesService.getScriptProperties();
  const keys = Object.keys(props.getProperties()).filter(function (k) {
    return k === 'R_' + PURGE || k === 'U_' + PURGE || k === 'B_' + PURGE || k === 'A_' + PURGE || k === 'K_' + PURGE || k === 'L_' + PURGE
      || k === 'T_' + PURGE || k === 'X_' + PURGE || k === 'N_' + PURGE || k.indexOf('S_' + PURGE + '_') === 0;
  });
  keys.forEach(function (k) { props.deleteProperty(k); });
  Logger.log(PURGE + ' を消しました（' + keys.length + '項目）');
}

// CLOSE_BIRTH に回の名前を入れて動かすと、その回の生年月日を消し、消す前の年上からの順だけを残す（大会の後。以後は受け付けない。終わったら '' に戻す）
const CLOSE_BIRTH = '';
function closeBirth() {
  if (!KAI_RE.test(CLOSE_BIRTH)) { Logger.log('CLOSE_BIRTH に回の名前を入れてください'); return; }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    snap_();
    if (get_('A_' + CLOSE_BIRTH) !== null) { Logger.log(CLOSE_BIRTH + ' は締め切り済みです'); return; }
    set_('A_' + CLOSE_BIRTH, JSON.stringify(ageRank_(json_('B_' + CLOSE_BIRTH, {}))));
    if (get_('B_' + CLOSE_BIRTH) !== null) del_('B_' + CLOSE_BIRTH);
    Logger.log(CLOSE_BIRTH + ' の生年月日を消し、年上からの順だけを残しました');
  } finally {
    SNAP = null;
    lock.releaseLock();
  }
}

// 全部を消す（すべての回と送信履歴）。元に戻せないので、RESET に「全部消す」と入れて保存してから動かしたときだけ消す（エディタの関数の欄で押し間違えても、消えないように。2026-12-27。終わったら '' に戻す）
const RESET = '';
function resetAll() {
  if (RESET !== '全部消す') { Logger.log('何も消していません。全部を消すときは、RESET に「全部消す」と入れて保存し、もう一度実行してください。'); return; }
  PropertiesService.getScriptProperties().deleteAllProperties();
  Logger.log('全部を消しました。RESET を空に戻して、保存してください。');
}
