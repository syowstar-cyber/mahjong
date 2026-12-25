# -*- coding: utf-8 -*-
"""普段の回の結果を、保管庫に残す形（Markdown）で出す。受け口の点数と会ごとの kai/g/<会>/taikai.json・kumiawase.json から、
点数入力ページと同じ決まりで予選の集計と最終順位を計算する（決まりの正典は kai/README.md の「計算のきまり」）。
くじの会で kumiawase.json に表がなければ、型（kata.json）と受け口のくじの番号（運営用ページで入れたもの）から表を作る（ページと同じ。第21回から）。
名前は受け口の名簿から読む＝出力には名前が入る。公開リポに置かず、保管庫へだけ書く。

使い方:
  python kai/tools/kekka.py                    … 受け口から読んで、標準出力に出す
  python kai/tools/kekka.py --data 控え.json   … 受け口の返事（GET の JSON）を保存したファイルから出す（試験用）
  python kai/tools/kekka.py --group halujan              … 記録ごとに回を分ける会（Halu雀）の、記録の名前の一覧（新しい順。人の名前は出さない）
  python kai/tools/kekka.py --group halujan --k <記録>   … その記録の結果
  --group で会を選ぶ（既定は halu）。--config / --kumi / --kata は試験用（既定は kai/g/<会>/ の3つ）"""
import argparse, datetime, functools, itertools, json, re, sys, urllib.parse, urllib.request
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import kumiawase as K  # noqa: E402  同じフォルダの組み合わせの道具（くじの表を作る lottery_rounds を使う）
KAI = Path(__file__).resolve().parents[1]
WINDS = ["東", "南", "西", "北"]
pn = lambda p: int(p[1:])


def fpt(n):
    """0.1ポイント単位の整数を、点数入力ページと同じ形（+12.3／−4.0／0.0）にする"""
    return ("+" if n > 0 else "−" if n < 0 else "") + f"{abs(n) / 10:,.1f}"


def table_pts(raws, cfg):
    """1卓のポイント（0.1単位）。順位点は返し以上の人数で選ぶ（表のとき）。1位にオカ。同点は分けて、余りは起家に近い方へ。
    ハコ下なしの半荘（点数の設定の hako が False）は、0点より下を0点として数え、足りなくなった分を1位から引く。
    半荘ごとに五捨六入する会（maru が True）は、点棒を1,000点きざみにして数え、差を1位で合わせる（着順と浮きは、元の点棒で決める）"""
    M, ret = cfg["mode"], cfg["return"]
    if len(raws) != M:
        return [None] * len(raws)
    u = cfg["uma"]
    if isinstance(u, dict):
        u = u.get(str(sum(1 for r in raws if r >= ret)), u["1"])
    use = [max(r, 0) for r in raws] if cfg.get("hako") is False else raws
    use = [settei_maru(r, 1000) for r in use] if cfg.get("maru") else use
    oka = ((ret - cfg["start"]) * M - (sum(use) - sum(raws))) // 100
    bonus = [round(x * 10) + (oka if i == 0 else 0) for i, x in enumerate(u)]
    order = sorted(range(M), key=lambda i: (-raws[i], i))
    pts, k = [None] * M, 0
    while k < M:
        j = k
        while j + 1 < M and raws[order[j + 1]] == raws[order[k]]:
            j += 1
        s, n = sum(bonus[k:j + 1]), j - k + 1
        base, rem = s // n, s - (s // n) * n
        for m in range(k, j + 1):
            i = order[m]
            pts[i] = (use[i] - ret) // 100 + base + (1 if m - k < rem else 0)
        k = j + 1
    return pts


def table_places(raws, M):
    """1卓の順位（席の順に (上, 下)）。同じ点棒で並んだ人は、並んだ順位の幅（1位と2位で並べば (1, 2)）"""
    if len(raws) != M:
        return [None] * len(raws)
    order = sorted(range(M), key=lambda i: (-raws[i], i))
    out, k = [None] * M, 0
    while k < M:
        j = k
        while j + 1 < M and raws[order[j + 1]] == raws[order[k]]:
            j += 1
        for m in range(k, j + 1):
            out[order[m]] = (k + 1, j + 1)
        k = j + 1
    return out


def junni_split(n, mode):
    """順位決定戦の卓の人数（点数入力ページの junniSplit と同じ）。mode 人ずつに分け、余りは下の卓から1人ずつ足す（3麻だけ）"""
    k = n // mode
    add = min(n - k * mode, k) if mode == 3 else 0
    return [mode + (1 if i >= k - add else 0) for i in range(k)]


# ---- 点数の設定（持ち点・返し点・順位点・ハコ下・罰符・差しウマ・チップ・端数） ----
# taikai.json の settei が true の会だけ。受け口の名簿の P10 から後に置いた設定を読む。置き場の決まりと計算は kai/settei.js と同じ（どちらかを直したら、もう片方も直す）
def settei_nums(s):
    return [int(x) for x in s.split(",")] if isinstance(s, str) and re.fullmatch(r"-?[0-9]{1,4}(,-?[0-9]{1,4})*", s) else None


def settei_uma(s, M):
    """順位点。着順だけなら並び。浮き（返し点以上の人）の人数で変えるとき（w＋2桁ずつ）は、{"0": 1人浮きと同じ, "1": [1位から], …} の表。形がおかしければ None"""
    if isinstance(s, str) and re.fullmatch(rf"w([0-9][0-9]){{{(M - 1) ** 2}}}", s):
        a, t = [int(s[i:i + 2]) for i in range(1, len(s), 2)], {}
        for k in range(1, M):
            b = [x if i < k - 1 else -x for i, x in enumerate(a[(k - 1) * (M - 1):k * (M - 1)])]
            t[str(k)] = [-sum(b)] + b
        return {"0": t["1"], **t}
    u = settei_nums(s)
    return u if u and len(u) == M and sum(u) == 0 else None


def settei_hasu(roster):
    """端数の扱い。0＝そのまま、1＝半荘ごとに五捨六入、2＝最後（全部確定したとき）に合計を五捨六入"""
    return {"1": 1, "2": 2}.get(roster.get("P98"), 0)


def settei_maru(x, u):
    """五捨六入で u のきざみにする（点棒は1,000、合計は10＝1ポイント）。マイナスも、大きさで同じに見る"""
    a = (abs(x) * 10 + u * 4) // (u * 10) * u
    return a if x > 0 else -a


def settei_at(cfg, roster, r):
    """r半荘目に使う設定。「f半荘目から」のうち、f が r 以下でいちばん大きいもの。なければ taikai.json の数字（ハコ下あり・罰符なし・差しウマなし）。
    ①の後ろは、「,1」＝ハコ下なし、「,h,b」＝罰符 b ポイント（h: ハコ下あり0・なし1）、その後の「,1」＝飛ばした人がもらう（bapw。なければ1位）。maru＝点棒を半荘ごとに五捨六入する"""
    M, maru = cfg["mode"], settei_hasu(roster) == 1
    n = M * (M - 1) // 2
    three = lambda x: s if (s := settei_nums(x)) and len(s) == 3 else [0, 0, 0]
    for f in range(min(int(r), 20), 0, -1):
        k1, k2, k3, k4 = (roster.get(f"P{10 + (f - 1) * 4 + k}") for k in range(4))
        m, u = re.fullmatch(r"([0-9]{2,3}),([0-9]{2,3})(?:,(1)|,([01]),([1-9][0-9]?|100)(,1)?)?", k1 or ""), settei_uma(k2, M)
        if m and 10 <= int(m[1]) <= int(m[2]) and u:
            return {"start": int(m[1]) * 100, "return": int(m[2]) * 100, "uma": u, "hako": not m[3] and m[4] != "1", "bap": int(m[5] or 0), "bapw": bool(m[6]), "sashi": [max(0, x) for x in (three(k3) + three(k4))[:n]], "maru": maru}
    return {"start": cfg["start"], "return": cfg["return"], "uma": cfg["uma"], "hako": True, "bap": 0, "bapw": False, "sashi": [0] * n, "maru": maru}


def settei_pairs(cfg, v):
    """差しウマのある組 [(P番号, P番号, ポイント)]"""
    return [(f"P{i}", f"P{j}", w) for (i, j), w in zip(itertools.combinations(range(1, cfg["mode"] + 1), 2), v["sashi"]) if w]


def settei_sashi(cfg, v, rec):
    """1半荘の差しウマ（0.1単位）{P番号: ポイント}。点棒が多い人が ＋、少ない人が −。同じ点棒なら動かない"""
    raw, out = dict(zip(rec["p"], rec["raw"])), {p: 0 for p in rec["p"]}
    for a, b, w in settei_pairs(cfg, v):
        if a in raw and b in raw and raw[a] != raw[b]:
            d = w * 10 if raw[a] > raw[b] else -w * 10
            out[a] += d
            out[b] -= d
    return out


def settei_toba(roster, r, p):
    """p が r半荘目にハコ下になったとき、飛ばした人（P94 から。r文字目）。'P0'＝いない（流局など）、''＝まだ選んでいない"""
    x = str(roster.get(f"P{93 + pn(p)}") or "")[int(r) - 1:int(r)]
    return "P" + x if x and x in "01234" else ""


def settei_bappu(v, roster, r, rec):
    """1半荘のハコ下の罰符（0.1単位）{P番号: ポイント}。0点より下の人が、1人ずつ払う。もらうのは1位（同点なら分ける。割り切れない分は前に並んだ方＝起家に近い方）か、飛ばした人（いなければ1位）"""
    out = {p: 0 for p in rec["p"]}
    if not v["bap"]:
        return out
    top = [p for p, x in zip(rec["p"], rec["raw"]) if x == max(rec["raw"])]
    pot, w = 0, v["bap"] * 10
    for p, x in zip(rec["p"], rec["raw"]):
        if x < 0:
            q = settei_toba(roster, r, p) if v["bapw"] else ""
            out[p] -= w
            if q in out and q != p:
                out[q] += w
            else:
                pot += w
    for i, p in enumerate(top):
        out[p] += pot // len(top) + (1 if i < pot % len(top) else 0)
    return out


def settei_chip(cfg, roster):
    """チップ。on＝あり、start＝はじめの枚数、rate＝1枚のポイント（0.1単位）、end＝数えた枚数（P1 から順。まだなら None）"""
    a, e = settei_nums(roster.get("P90")), settei_nums(roster.get("P91"))
    ok = bool(a) and len(a) == 3 and a[1] > 0 and a[2] > 0
    on = ok and a[0] == 1
    return {"on": on, "start": a[1] if ok else 20, "rate": a[2] if ok else 10, "end": e if on and e and len(e) == cfg["mode"] else None}


def fetch(cfg):
    api = str(cfg.get("api") or "").strip()
    if not api:
        raise SystemExit("taikai.json の api が空（受け口が未設定）。--data で控えのファイルを渡す")
    url = api + ("&" if "?" in api else "?") + "kai=" + urllib.parse.quote(cfg["kai"])
    with urllib.request.urlopen(url, timeout=30) as r:
        j = json.loads(r.read().decode("utf-8"))
    if not j.get("ok"):
        raise SystemExit(f"受け口がエラーを返した: {j.get('error')}")
    return j["data"]


def build(cfg, kumi, data):
    M, R, T = cfg["mode"], cfg["prelim"], cfg["final"]["tables"]
    H = cfg["final"]["hanchan"] if T > 0 else 0
    # 半荘の数を決めない会（jiyu。2026-12-23）は、点数が入った最後の半荘まで（ページの applyJiyu と同じ考え方）。決勝のない会は「予選」と呼ばない
    jiyu = cfg.get("jiyu") is True
    if jiyu:
        R = max([int(r) for r, x in (data.get("rounds") or {}).items() if r.isdigit() and x], default=0)
    yo = "予選" if T > 0 else ""
    prelim = [str(i) for i in range(1, R + 1)]
    finals = [f"F{i}" for i in range(1, H + 1)]
    # 順位決定戦（final.junni が 1）は、決勝1半荘目（F1）の決勝の卓の後ろの番号の卓
    junni = T > 0 and cfg["final"].get("junni") == 1
    is_junni = lambda r, t: junni and r == "F1" and int(t) > T
    rounds, roster = data.get("rounds") or {}, data.get("roster") or {}
    dn = lambda p: f"{roster[p]}（{p}）" if roster.get(p) else p
    players = {f"P{i}" for i in range(1, cfg["players"] + 1)}
    for r in rounds.values():
        for rec in r.values():
            players |= set(rec.get("p", []))
    # 点数の設定を画面から変えられる会（settei。2026-12-24）は、半荘ごとの設定で計算し、罰符・差しウマ・チップも合計に足す
    settei = cfg.get("settei") is True
    at = {r: settei_at(cfg, roster, r) for r in prelim} if settei else {}
    bap, sashi, chips = {p: 0 for p in players}, {p: 0 for p in players}, {p: 0 for p in players}
    paid = False   # 罰符を払った人がいるか
    chip = settei_chip(cfg, roster) if settei else {"on": False, "end": None}
    tot, cnt, by = {p: 0 for p in players}, {p: 0 for p in players}, {p: {} for p in players}
    # 平均順位は12倍の整数で持つ（並んだ人は幅の真ん中＝1位と2位で並べば1.5位）。最下位の回数も12倍（並んだ人数で割る）
    pos, last = {p: 0 for p in players}, {p: 0 for p in players}
    for r in prelim:
        for rec in (rounds.get(r) or {}).values():
            for d, xs in ((bap, settei_bappu(at[r], roster, r, rec)), (sashi, settei_sashi(cfg, at[r], rec))) if settei else ():
                paid = paid or (d is bap and any(xs.values()))
                for p, v in xs.items():
                    d[p] += v
                    tot[p] += v
            for p, v, w in zip(rec["p"], table_pts(rec["raw"], {**cfg, **at[r]} if settei else cfg), table_places(rec["raw"], M)):
                if v is None:
                    continue
                tot[p] += v
                cnt[p] += 1
                by[p][r] = v
                pos[p] += (w[0] + w[1]) * 6
                if w[1] == M:
                    last[p] += 12 // (w[1] - w[0] + 1)
    for i, e in enumerate(chip["end"] or [], 1):
        chips[f"P{i}"] = (e - chip["start"]) * chip["rate"]
        tot[f"P{i}"] += chips[f"P{i}"]
    rk = sorted(players, key=lambda p: (-tot[p], pn(p)))
    # 合計が同じかたまりの並べ方（点数入力ページの tieCmp と同じ）。doten が heikin の会は、予選の平均順位が上（小さい方）→ 最下位の率が低い方。
    # nenrei の会は、全員の生年月日が入っていれば年上から（受け口の agerank＝年上からの順）。どちらも同じ人どうしは同点のまま
    heikin = cfg.get("doten") == "heikin"
    agerank = (data.get("agerank") or {}) if cfg.get("nenrei") is True else {}
    age = lambda p: agerank[p] if isinstance(agerank.get(p), int) else None

    def tie_cmp(g):
        if heikin:
            def c(a, b):
                if (cnt[a] > 0) != (cnt[b] > 0):
                    return -1 if cnt[a] > 0 else 1
                if not cnt[a]:
                    return 0
                return (pos[a] * cnt[b] - pos[b] * cnt[a]) or (last[a] * cnt[b] - last[b] * cnt[a])
            return c
        if all(age(p) is not None for p in g):
            return lambda a, b: age(a) - age(b)
        return None
    cmpof, i = {}, 0
    while i < len(rk):
        j = i
        while j + 1 < len(rk) and tot[rk[j + 1]] == tot[rk[i]]:
            j += 1
        g = rk[i:j + 1]
        c = tie_cmp(g) if len(g) > 1 else None
        if c:
            rk[i:j + 1] = sorted(g, key=functools.cmp_to_key(lambda a, b, c=c: c(a, b) or pn(a) - pn(b)))
            cmpof.update((p, c) for p in g)
        i = j + 1
    prank = {}
    for i, p in enumerate(rk):
        q = rk[i - 1] if i else None
        prank[p] = prank[q] if q and tot[q] == tot[p] and (p not in cmpof or cmpof[p](q, p) == 0) else i + 1

    # 「最後に五捨六入」の会は、全部確定したら合計を1ポイントきざみにする（順位は、丸める前の合計で決めた後）。差は1位が引き受ける（1位が同点なら分ける）
    hasu, hs, locks = settei_hasu(roster) if settei else 0, {p: 0 for p in players}, {int(x) for x in (cfg.get("locked") or []) + (data.get("locked") or []) if str(x).isdigit()}
    kari = dict(tot)   # 丸める前の合計（同じ合計だったかを見る）
    if hasu == 2 and all(i in locks for i in range(1, cfg["prelim"] + 1)):
        top = [p for p in rk if prank[p] == 1]
        q, m = divmod(sum(tot.values()) - sum(settei_maru(tot[p], 10) for p in rk if p not in top), len(top))
        for p in rk:
            v = q + (1 if top.index(p) < m else 0) if p in top else settei_maru(tot[p], 10)
            hs[p], tot[p] = v - tot[p], v

    def kime(p):
        """同じ合計の人と、何で順位が分かれたか（点数入力ページの tieBy と同じ）"""
        if not heikin:
            return "年齢"
        same = any(q != p and cnt[q] > 0 and kari[q] == kari[p] and pos[p] * cnt[q] == pos[q] * cnt[p] for q in players)
        return f"{M}着率" if same else "平均順位"
    # 決勝: 決勝の点数が入った人を上に。1半荘なら素点、複数なら決勝のポイント合計。卓をまたいで比べ、同点は予選の順位（1半荘の同じ卓は起家に近い方）
    fin = {}
    for r in finals:
        for t, rec in (rounds.get(r) or {}).items():
            if is_junni(r, t):
                continue
            for s, (p, v) in enumerate(zip(rec["p"], table_pts(rec["raw"], cfg))):
                f = fin.setdefault(p, {"p": p, "pts": 0, "n": 0, "raw": None, "table": t, "seat": s})
                if v is None:
                    continue
                f["pts"] += v
                f["n"] += 1
                if r == "F1":
                    f["raw"], f["table"], f["seat"] = rec["raw"][s], t, s
    single = H == 1
    score = lambda f: (f["raw"] if f["raw"] is not None else float("-inf")) if single else (f["pts"] if f["n"] else float("-inf"))

    def cmp(a, b):
        if score(a) != score(b):
            return -1 if score(a) > score(b) else 1
        if single and a["table"] == b["table"]:
            return a["seat"] - b["seat"]
        return prank[a["p"]] - prank[b["p"]]
    fl = sorted(fin.values(), key=functools.cmp_to_key(lambda a, b: cmp(a, b) or pn(a["p"]) - pn(b["p"])))
    rows = []
    for i, f in enumerate(fl):
        same = i > 0 and cmp(fl[i - 1], f) == 0
        if same:
            rows[-1]["tie"] = True
        rows.append({"rank": rows[-1]["rank"] if same else i + 1, "tie": same, "p": f["p"], "how": "決勝",
                     "val": (f"{f['raw']:,}点" if f["raw"] is not None else "") if single else f"{fpt(f['pts'])}（{f['n']}/{H}）"})
    # 順位決定戦: 卓の番号の順に、卓の中は素点の多い順（卓をまたいで入れ替わらない）。同じ素点は予選の順位が上の方
    placed = {x["p"] for x in rows}
    for t, rec in sorted(((t, rec) for t, rec in (rounds.get("F1") or {}).items() if is_junni("F1", t)), key=lambda x: int(x[0])):
        raw = dict(zip(rec["p"], rec["raw"]))
        key = lambda p: (-raw[p], prank[p])
        ps = sorted((p for p in rec["p"] if p not in placed), key=lambda p: (key(p), pn(p)))
        base = len(rows)
        for i, p in enumerate(ps):
            same = i > 0 and key(ps[i - 1]) == key(p)
            if same:
                rows[-1]["tie"] = True
            rows.append({"rank": rows[-1]["rank"] if same else base + i + 1, "tie": same, "p": p, "how": "順位決定戦", "val": f"{raw[p]:,}点"})
            placed.add(p)
    K, rest = len(rows), [p for p in rk if p not in placed]
    for j, p in enumerate(rest):
        same = j > 0 and prank[rest[j - 1]] == prank[p]
        if same:
            rows[-1]["tie"] = True
        rows.append({"rank": rows[-1]["rank"] if same else K + j + 1, "tie": same, "p": p, "how": yo or "合計", "val": fpt(tot[p]) if cnt[p] else ""})
    # 入力のそろい具合（組み合わせ表の卓の数。表がなければ人数から）。決勝1半荘目は、順位決定戦の卓も数える
    kr = (kumi or {}).get("rounds") or {}
    want = {r: len((kr.get(r) or {}).get("tables") or []) or len(players) // M for r in prelim}
    want.update({r: T for r in finals})
    if junni:
        gone = (kr.get(prelim[-1]) or {}).get("out", [])
        want["F1"] += len(junni_split(len(players) - len(gone) - T * M, M))
    short = [f"{r}半荘目 {len(rounds.get(r) or {})}/{want[r]}卓" if r.isdigit() else f"決勝{r[1:]} {len(rounds.get(r) or {})}/{want[r]}卓"
             for r in prelim + finals if len(rounds.get(r) or {}) < want[r]]
    # 数を決めない会で間が空くのは、取り消したとき（次の半荘は自動で選ばれるため）。そろっていない扱いにしない
    aki = [r for r in prelim if not rounds.get(r)] if jiyu else []
    short = [] if jiyu else short
    rest_by = {r: (kr.get(r) or {}).get("rest", []) for r in prelim}
    out_by = {r: (kr.get(r) or {}).get("out", []) for r in prelim}
    out_last = (kr.get(prelim[-1]) or {}).get("out", []) if prelim else []
    # 出力
    L = [f"# {cfg.get('group') or cfg.get('title', '')} {cfg.get('date') or cfg['kai']}", ""]
    rule = f"{M}麻・{yo}{R}半荘" + (f"・決勝{T}卓{H}半荘" if H else "") + ("・順位決定戦1半荘" if junni else "") + ("" if settei else f"・{cfg['start']:,}点持ち{cfg['return']:,}点返し")
    L += [f"- {cfg.get('title', '')}（{rule}）。", f"- 出席 {len(players)}人。{'最終更新' if settei else '点数の最終更新'} {data.get('updated') or '―'}。"]
    if settei:
        # 同じ設定が続く半荘は、まとめて1行にする
        for _, rs in itertools.groupby(prelim, key=lambda r: at[r]):
            rs = list(rs)
            v, sp = at[rs[0]], f"{rs[0]}〜{rs[-1]}半荘目" if len(rs) > 1 else f"{rs[0]}半荘目"
            row = lambda u: "／".join(fpt(round(x * 10)) for x in u)
            L.append(f"- 点数の設定（{sp}）: {v['start']:,}点持ち{v['return']:,}点返し・順位点 " + (row(v["uma"]) if isinstance(v["uma"], list) else "、".join(f"{k}人浮き {row(u)}" for k, u in v["uma"].items() if k != "0"))
                     + f"・ハコ下{'あり' if v['hako'] else 'なし'}・罰符 " + (f"{v['bap']}pt（{'飛ばした人' if v['bapw'] else '1位'}がもらう）" if v["bap"] else "なし") + "・差しウマ " + ("、".join(f"{dn(a)}と{dn(b)} {w}pt" for a, b, w in settei_pairs(cfg, v)) or "なし") + "。")
        L.append("- チップ: " + (f"1人{chip['start']}枚から・1枚 {chip['rate'] / 10:.1f}pt。" + ("数えた枚数は " + "・".join(f"{dn(f'P{i}')} {e}枚" for i, e in enumerate(chip["end"], 1)) if chip["end"] else "枚数がまだ入っていない（合計に足していない）") if chip["on"] else "なし") + "。")
        L.append("- 端数: " + ("そのまま", "半荘ごとに五捨六入（差は1位で合わせる）", "最後に五捨六入（" + ("差は1位で合わせる。順位は、丸める前の合計で決めた" if any(hs.values()) else "端数が出なかったか、まだ完了していない") + "）")[hasu] + "。")
    if cfg.get("heya"):
        L.append(heya_shounin(cfg, data, dn))
    if out_last:
        L.append(f"- 途中で抜けた人: {'・'.join(dn(p) for p in out_last)}。")
    if jiyu:
        L.append("- 間で空いている半荘: " + ("、".join(f"{r}半荘目" for r in aki) if aki else "なし") + "。")
    else:
        L.append("- 点数がそろっていない半荘: " + ("、".join(short) if short else "なし") + "。")
    L += ["", "## 最終順位", "", "| 順位 | 名前 | 決め方 | 点 |", "|---|---|---|---|"]
    for x in rows:
        win = "　優勝" if x["rank"] == 1 and not x["tie"] and not short else ""
        L.append(f"| {x['rank']}{' 同点' if x['tie'] else ''} | {dn(x['p'])}{win} | {x['how']} | {x['val']} |")
    # 罰符（払った人がいるときだけ）・差しウマ・チップ（使った会だけ）・端数（最後に五捨六入して動いたときだけ）の列
    ex = ([("罰符", bap)] if paid else []) + ([("差しウマ", sashi)] if any(any(v["sashi"]) for v in at.values()) else []) + ([("チップ", chips)] if chip["end"] else []) + ([("端数", hs)] if any(hs.values()) else [])
    L += ["", f"## {yo or '半荘ごと'}の集計", "", "| 順位 | 名前 | " + " | ".join(prelim + [t for t, _ in ex]) + " | 合計 |", "|---|---|" + "---|" * (len(prelim) + len(ex)) + "---|"]
    for p in rk:
        cells = [fpt(by[p][r]) if r in by[p] else ("抜け" if p in rest_by[r] else "お休み" if p in out_by[r] else "") for r in prelim] + [fpt(d[p]) for _, d in ex]
        tie = cnt[p] > 0 and any(q != p and cnt[q] > 0 and prank[q] == prank[p] for q in players)
        split = p in cmpof and cnt[p] > 0 and any(q != p and cnt[q] > 0 and kari[q] == kari[p] for q in players)
        mark = " 同点" if tie else f" {kime(p)}" if split else ""
        L.append(f"| {prank[p]}{mark} | {dn(p)} | " + " | ".join(cells) + f" | {fpt(tot[p]) if cnt[p] else ''} |")
    # 数を決めない会は1卓だけで、名簿の順に入れる（席の順ではない）ので、卓の番号と風を付けない
    L += ["", "## 半荘ごとの点棒" if jiyu else "## 卓ごとの点棒", ""]
    for r in prelim + finals:
        recs = rounds.get(r) or {}
        if not recs:
            continue
        L.append(f"- {r + '半荘目' if r.isdigit() else '決勝' + r[1:]}: " + "／".join(
            f"{'順位決定戦' if is_junni(r, t) else ''}{'' if jiyu else t + '卓 '}" + "・".join(f"{'' if jiyu else WINDS[i]}{dn(p)} {recs[t]['raw'][i]:,}" for i, p in enumerate(recs[t]["p"])) for t in sorted(recs, key=int)))
    return "\n".join(L) + "\n", rows


def kuji_kumi(cfg, kata_path, data):
    """くじの会で kumiawase.json に表がないとき: 型（kata.json）と受け口のくじの番号（data の kuji。運営用ページで入れる）から表を作る。
    ページの applyKuji と同じ（型の回と抽せんの日・番号の抽せんの日が合い、番号が4桁のときだけ）。作れなければ None"""
    q = data.get("kuji")
    if not isinstance(q, dict) or not kata_path.exists():
        return None
    kata = json.loads(kata_path.read_text(encoding="utf-8"))
    n4 = str(q.get("n4") or "")
    if kata.get("kai") != cfg["kai"] or kata.get("date") != str(cfg["kuji"]) or q.get("date") != kata.get("date") or not re.fullmatch(r"\d{4}", n4):
        return None
    return {"kai": cfg["kai"], "kuji": {"date": kata["date"], "n4": n4}, "rounds": K.lottery_rounds(kata, n4)}


# ---- 記録ごとに回を分ける会（taikai.json に heya がある会。Halu雀） ----
# 記録の名前と置き場の決まりは kai/heya.js と同じ（どちらかを直したら、もう片方も直す）
K_RE = re.compile(r"(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])-([34])([01]\d|2[0-3])([0-5]\d)[a-z0-9]{2}")


def heya_conf(cfg, k):
    """記録 k の大会設定（回の名前・人数・日付。3人麻雀は taikai.json の sanma の数字）"""
    m = K_RE.fullmatch(k)
    if not m:
        raise SystemExit("--k の形が違う（結果のページの URL の k= の後。例 20261226-41305bk）")
    n = int(m[4])
    return {**cfg, **(cfg["sanma"] if n == 3 else {}), "kai": f"{cfg['heya']}-{k}", "mode": n, "players": n, "date": f"{m[1]}-{m[2]}-{m[3]}"}


def heya_mark(M, data):
    """名前・点数の設定・全部の半荘の点棒から作る目印（heya.js の mark と同じ。FNV-1a の32ビットを、UTF-16 の1単位ずつ。36進の7けた）"""
    R, rounds = data.get("roster") or {}, data.get("rounds") or {}
    L = [R.get(f"P{i}") or "" for i in range(1, M + 1)] + [f"{k} {R[k]}" for k in sorted(R) if re.fullmatch(r"P(?!92|93|99)[1-9]\d", k)]
    L += [f"{r} {t} {','.join(v['p'])} {','.join(map(str, v['raw']))}" for r in sorted((r for r in rounds if r.isdigit()), key=int) for t, v in sorted(rounds[r].items())]
    h, b, s = 2166136261, "\n".join(L).encode("utf-16-le"), ""
    for i in range(0, len(b), 2):
        h = (h ^ int.from_bytes(b[i:i + 2], "little")) * 16777619 & 0xFFFFFFFF
    for _ in range(7):
        h, r = divmod(h, 36)
        s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
    return s


def heya_shounin(cfg, data, dn):
    """だれが点数を承認したかの行。名簿の P5〜P8 が、P1〜P4 の人の「1,目印,月日時分」。目印がいまの中身と違えば数えない（承認の後に直した）"""
    R, M, x = data.get("roster") or {}, cfg["mode"], heya_mark(cfg["mode"], data)
    if any(str(i) not in map(str, data.get("locked") or []) for i in range(1, cfg["prelim"] + 1)):
        return "- 承認: まだ完了していない。"
    at = {f"P{i}": re.fullmatch(rf"1,{x},(\d\d)(\d\d)(\d\d)(\d\d)", R.get(f"P{i + 4}") or "") for i in range(1, M + 1)}
    done = "・".join(f"{dn(p)} {int(m[1])}月{int(m[2])}日 {m[3]}:{m[4]}" for p, m in at.items() if m)
    left = "・".join(dn(p) for p, m in at.items() if not m)
    return f"- 承認: まだの人 {left}（正式な記録ではない）。" + (f"承認した人 {done}。" if done else "") if left else f"- 承認: {M}人全員（{done}）。正式な記録。"


def heya_list(cfg):
    """記録の名前（新しい順。一覧から消した記録は出さない）"""
    ks, gone = set(), set()
    for y in range(2026, datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).year + 1):
        for n in itertools.count(1):
            R = fetch({**cfg, "kai": f"{cfg['heya']}-{y}" + (f"-{n}" if n > 1 else "")}).get("roster") or {}
            for v in R.values():
                k = v.split(" ")[0]
                if K_RE.fullmatch(k):
                    (gone if " " in v else ks).add(k)
            if len(R) < 99:
                break
    return sorted(ks - gone, reverse=True)


def main():
    ap = argparse.ArgumentParser(description="普段の回の結果を保管庫に残す形で出す")
    ap.add_argument("--group", default="halu", help="会（kai/g/<会>/ の設定を使う。既定は halu）")
    ap.add_argument("--config")
    ap.add_argument("--kumi")
    ap.add_argument("--kata")
    ap.add_argument("--data", help="受け口の返事（GET の JSON。data の中身か、{ok, data} のどちらでもよい）")
    ap.add_argument("--k", help="記録の名前（記録ごとに回を分ける会だけ。書かなければ、記録の一覧を出す）")
    a = ap.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,20}", a.group):
        raise SystemExit("--group は英小文字・数字・- で20字まで")
    gdir = KAI / "g" / a.group
    cfg = json.loads(Path(a.config or gdir / "taikai.json").read_text(encoding="utf-8"))
    if cfg.get("moved"):
        raise SystemExit(f"この会は名前が変わった。--group {cfg['moved']} を使う")
    if cfg.get("heya"):
        if not a.k:
            ks = heya_list(cfg)
            print("\n".join(f"{k}　{k[4:6]}月{k[6:8]}日 {k[10:12]}:{k[12:14]}　{k[9]}人麻雀" for k in ks) or "記録がまだない")
            return
        cfg = heya_conf(cfg, a.k)
    elif a.k:
        raise SystemExit("--k は、記録ごとに回を分ける会（taikai.json に heya がある会）だけで使う")
    # 人数未定の会（players を書かない。2026-11-17）は、まだ結果を作れない
    if cfg.get("players") is None:
        raise SystemExit("大会設定に players がない（人数未定）。人数が決まって点数が入ってから使う")
    kp = Path(a.kumi or gdir / "kumiawase.json")
    kumi = json.loads(kp.read_text(encoding="utf-8")) if kp.exists() else None
    if kumi and kumi.get("kai") != cfg["kai"]:
        kumi = None
    if a.data:
        d = json.loads(Path(a.data).read_text(encoding="utf-8"))
        data = d.get("data", d)
    else:
        data = fetch(cfg)
    if data.get("kai") not in (None, cfg["kai"]):
        raise SystemExit(f"受け口の回（{data.get('kai')}）が大会設定（{cfg['kai']}）と違う")
    if cfg.get("kuji") and not (kumi or {}).get("rounds"):
        kumi = kuji_kumi(cfg, Path(a.kata or gdir / "kata.json"), data) or kumi
    if cfg.get("jiyu") is True and not any(data.get("rounds", {}).values()):
        raise SystemExit("点数がまだ1半荘も入っていない")
    text, _ = build(cfg, kumi, data)
    sys.stdout.write(text)


if __name__ == "__main__":
    main()
