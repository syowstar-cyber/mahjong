# -*- coding: utf-8 -*-
"""普段の回の名簿を受け口へ送る・受け口を試す。受け口の URL と回の名前は会ごとの kai/g/<会>/taikai.json の api と kai から読む。
名前は受け口にだけ置く＝名簿のファイルは scratchpad に置き、リポに入れない。出力に名前は出さない（P番号と人数だけ）。

使い方:
  python kai/tools/meibo.py <名簿ファイル>   … 名簿を送る。ファイルは UTF-8 で1行1人「P1 呼び名」（空白かタブで区切る）
                                               渡した番号だけ直す（直したい人の行だけ送ってもよい）
  python kai/tools/meibo.py --show            … 受け口の名簿の人数と番号を出す
  python kai/tools/meibo.py --test            … 初回のテスト送信。回 setup-test に決勝最終実況と名簿と点数の設定と1卓と20半荘目を送り、読み直し、消して空に戻るかを見る
  --group で会を選ぶ（既定は halu）。--config は試験用（既定は kai/g/<会>/taikai.json）
人数未定の回の出欠は LINE を正とする（2026-12-05 主催）。出席が決まったら、主催にもらった呼び名で名簿ファイルを作って送る
（2026-11-17〜12-05 の、出席確認の一覧へ送る --shukketsu と、チェックから名簿を作る --kakutei は消した）
成功は1行目が OK で始まる。失敗は NG で始まり、終了コード 1"""
import argparse, json, re, sys, urllib.parse, urllib.request
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")
KAI = Path(__file__).resolve().parents[1]
P_RE = re.compile(r"^P([1-9]|[1-9][0-9])$")
TEST_KAI = "setup-test"


def http(url, body=None, timeout=30):
    """受け口へ GET（body なし）か POST（body あり・JSON を UTF-8 で）。返事の JSON を返す。
    Content-Type は text/plain（ページと同じ送り方）。日本語は Git Bash の curl だと崩れるので urllib で送る"""
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "text/plain;charset=utf-8"} if data else {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


class Api:
    def __init__(self, cfg, transport=http):
        self.url = str(cfg.get("api") or "").strip()
        if not self.url:
            raise SystemExit("NG taikai.json の api が空（受け口が未設定）")
        self.kai, self.t = cfg["kai"], transport

    def get(self, kai=None):
        return self.t(self.url + ("&" if "?" in self.url else "?") + "kai=" + urllib.parse.quote(kai or self.kai))

    def post(self, body):
        return self.t(self.url, body)


def read_names(path):
    names = {}
    for i, line in enumerate(Path(path).read_text(encoding="utf-8-sig").splitlines(), 1):
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        parts = re.split(r"[\s　]+", s, maxsplit=1)
        if len(parts) != 2 or not P_RE.match(parts[0]):
            raise SystemExit(f"NG 名簿の {i}行目の形が違う（「P1 呼び名」の形）")
        p, n = parts[0], parts[1].strip()
        if len(n) > 20 or re.search(r"[\x00-\x1f<>]", n):
            raise SystemExit(f"NG 名簿の {i}行目の名前が長すぎるか、使えない文字がある（{p}）")
        if p in names:
            raise SystemExit(f"NG 名簿に {p} が2回ある")
        names[p] = n
    if not names:
        raise SystemExit("NG 名簿が空")
    return names


def nums(ps):
    ps = sorted(ps, key=lambda p: int(p[1:]))
    return "・".join(ps) if len(ps) <= 6 else f"{ps[0]}〜{ps[-1]}（{len(ps)}人）"


def people(cfg, roster):
    """名簿のうち、人の分。点数の設定を画面から変えられる会（settei。2026-12-24）は、P10 から後が設定の置き場（kai/settei.js）"""
    return {p: n for p, n in roster.items() if cfg.get("settei") is not True or int(p[1:]) < 10}


def send(api, names, cfg):
    players = cfg.get("players")
    if len(people(cfg, names)) < len(names):
        raise SystemExit("NG この会の P10 から後は、点数の設定の置き場（人の名前を送らない）")
    # 人数未定の会（players を書かない。2026-11-17）は、番号の上限を見ない
    over = [p for p in names if players is not None and int(p[1:]) > players]
    if over:
        print(f"注意: taikai.json の players（{players}）より大きい番号がある {nums(over)}")
    j = api.post({"action": "roster", "kai": api.kai, "names": names})
    if not j.get("ok"):
        raise SystemExit(f"NG 受け口が断った: {j.get('error')}")
    got = j["data"]["roster"]
    miss = [p for p in names if got.get(p) != names[p]]
    if miss:
        raise SystemExit(f"NG 送った名前が受け口に入っていない {nums(miss)}")
    print(f"OK roster 送った {len(names)}人（{nums(names)}）・受け口の名簿は {len(people(cfg, got))}人")


def show(api, cfg):
    j = api.get()
    if not j.get("ok"):
        raise SystemExit(f"NG 受け口がエラーを返した: {j.get('error')}")
    r = people(cfg, j["data"]["roster"])
    print(f"OK show 回 {api.kai}・名簿 {len(r)}人（{nums(r) if r else 'なし'}）・点数の入った半荘 {len(j['data']['rounds'])}・最終更新 {j['data']['updated'] or '―'}")


def test(api):
    """回 setup-test で、決勝最終実況→名簿→点数の設定（送って消す）→1卓→読み直し→取り消し→20半荘目の4人→名簿と実況を消す→空に戻る、を確かめる（送信履歴 LOG と最終更新 U_setup-test は残る）"""
    steps = []
    def need(ok, what):
        steps.append(("OK " if ok else "NG ") + what)
        if not ok:
            print("\n".join(steps))
            raise SystemExit(f"NG test（{what}）")
    # 実況を最初に送る（古い受け口は action で断り、何も書かない＝setup-test に残り物を作らない）
    live = {"seats": ["P2", "P3", "P1"], "kyoku": 5, "honba": 1, "kyotaku": 1, "raw": [52000, 30000, 22000], "end": False}
    j = api.post({"action": "live", "kai": TEST_KAI, "live": live})
    if j.get("error") == "action":
        raise SystemExit("NG test 受け口が古い（決勝最終実況に未対応）。kai/gas/README.md の手順で新しいバージョンをデプロイする")
    need(j.get("ok") and (j["data"].get("live") or {}).get("raw") == live["raw"], "決勝最終実況を送る")
    j = api.post({"action": "roster", "kai": TEST_KAI, "names": {"P1": "テスト１", "P2": "テスト２"}})
    need(j.get("ok") and j["data"]["roster"].get("P1") == "テスト１", "名簿（日本語）を送る")
    # 点数の設定を変えられる会（taikai.json の settei）は、名簿の空き番号に設定を置く（2026-12-24。形は kai/README.md。どれも長さがいちばん長い値）
    st = {"P10": "600,600", "P11": "100,100,-100,-100", "P12": "100,100,100", "P89": "100,100,100", "P90": "1,999,999", "P91": "-999,9999,-999,9999", "P92": "2026-12-26 13:02"}
    j = api.post({"action": "roster", "kai": TEST_KAI, "names": st})
    need(j.get("ok") and j["data"]["roster"] == {**st, "P1": "テスト１", "P2": "テスト２"}, "点数の設定を送る（名前は残る）")
    j = api.post({"action": "roster", "kai": TEST_KAI, "names": {k: "" for k in st}})
    need(j.get("ok") and j["data"]["roster"] == {"P1": "テスト１", "P2": "テスト２"}, "点数の設定を消す（名前は残る）")
    j = api.post({"action": "score", "kai": TEST_KAI, "round": "1", "table": 1, "p": ["P1", "P2", "P3"], "raw": [45000, 35000, 25000]})
    need(j.get("ok") and j["data"]["rounds"]["1"]["1"]["raw"] == [45000, 35000, 25000], "1卓（3人）を送る")
    j = api.post({"action": "score", "kai": TEST_KAI, "round": "1", "table": 2, "p": ["P1", "P4", "P5"], "raw": [35000, 35000, 35000]})
    need(not j.get("ok") and j.get("error") == "dup", "同じ半荘のほかの卓に同じ人を送ると断る")
    j = api.post({"action": "score", "kai": TEST_KAI, "round": "1", "table": 3, "p": ["P6", "P7", "P8"], "raw": [1000000, 0, 0]})
    need(not j.get("ok") and j.get("error") == "score", "範囲外の点数を断る")
    j = api.get(TEST_KAI)
    need(j.get("ok") and j["data"]["rounds"]["1"]["1"]["p"] == ["P1", "P2", "P3"] and j["data"]["roster"].get("P2") == "テスト２"
         and (j["data"].get("live") or {}).get("seats") == live["seats"], "読み直す（GET）")
    j = api.post({"action": "clear", "kai": TEST_KAI, "round": "1", "table": 1})
    need(j.get("ok") and "1" not in j["data"]["rounds"], "1卓を取り消す")
    # 半荘の数を決めない会（taikai.json の jiyu）は、上限の20半荘目まで使う（2026-12-23）
    four = {"action": "score", "kai": TEST_KAI, "table": 1, "p": ["P1", "P2", "P3", "P4"], "raw": [45000, 35000, 25000, -5000]}
    j = api.post({**four, "round": "20"})
    need(j.get("ok") and j["data"]["rounds"]["20"]["1"]["raw"] == four["raw"], "20半荘目（4人・マイナスあり）を送る")
    j = api.post({**four, "round": "21"})
    need(not j.get("ok") and j.get("error") == "round", "21半荘目を断る")
    j = api.post({"action": "clear", "kai": TEST_KAI, "round": "20", "table": 1})
    need(j.get("ok") and "20" not in j["data"]["rounds"], "20半荘目を取り消す")
    j = api.post({"action": "roster", "kai": TEST_KAI, "names": {"P1": "", "P2": ""}})
    need(j.get("ok") and not j["data"]["roster"], "名簿を消す")
    j = api.post({"action": "live", "kai": TEST_KAI, "live": None})
    need(j.get("ok") and j["data"].get("live") is None, "決勝最終実況を消す")
    j = api.get(TEST_KAI)
    need(j.get("ok") and not j["data"]["rounds"] and not j["data"]["roster"] and j["data"].get("live") is None, "空に戻った")
    print(f"OK test 受け口は使える（{len(steps)}項目）")
    print("\n".join(steps))


def main():
    ap = argparse.ArgumentParser(description="普段の回の名簿を受け口へ送る・受け口を試す")
    ap.add_argument("file", nargs="?", help="名簿ファイル（1行1人「P1 呼び名」）")
    ap.add_argument("--show", action="store_true")
    ap.add_argument("--test", action="store_true")
    ap.add_argument("--group", default="halu", help="会（kai/g/<会>/ の設定を使う。既定は halu）")
    ap.add_argument("--config")
    a = ap.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,20}", a.group):
        raise SystemExit("--group は英小文字・数字・- で20字まで")
    gdir = KAI / "g" / a.group
    cfg = json.loads(Path(a.config or gdir / "taikai.json").read_text(encoding="utf-8"))
    api = Api(cfg)
    if a.test:
        test(api)
    elif a.show:
        show(api, cfg)
    elif a.file:
        send(api, read_names(a.file), cfg)
    else:
        ap.print_help()


if __name__ == "__main__":
    try:
        main()
    except SystemExit as e:
        if isinstance(e.code, str):
            print(e.code)
            sys.exit(1)
        raise
    except Exception as e:   # 通信の失敗など
        print(f"NG {type(e).__name__}: {e}")
        sys.exit(1)
