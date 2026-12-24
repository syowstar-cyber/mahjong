# QRコードの画像を読んで、中の文字を出す（../qr.js を直したときの確かめ用。2026-12-24）。
# 使い方: python kai/tools/qr_check.py <画像.png> [あるはずの文字]
#   画面をそのまま撮った画像でよい（傾き・ゆがみのある写真は読まない）。型番 1〜10、誤り訂正 L/M/Q/H、数字・英数字・バイトの各方式。
#   あるはずの文字を渡すと、同じなら OK、違えば NG（終了コード 1）。
# 作る側（qr.js）の写しにならないように、規格（ISO/IEC 18004）の読み取りの手順だけで書いてある。誤りは直さず、1つでもあれば「誤りあり」と出す。
# Pillow と numpy を使う
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")

TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346]
ECC = {"L": [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], "M": [10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
       "Q": [13, 22, 18, 26, 18, 24, 18, 22, 20, 24], "H": [17, 28, 22, 16, 22, 28, 26, 26, 24, 28]}
BLOCKS = {"L": [1, 1, 1, 1, 1, 2, 2, 2, 2, 4], "M": [1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
          "Q": [1, 1, 2, 2, 4, 4, 6, 6, 8, 8], "H": [1, 1, 2, 4, 4, 4, 5, 6, 8, 8]}
ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]
LEVEL = {1: "L", 0: "M", 3: "Q", 2: "H"}
ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"


def poly_rem(value, bits, gen):
    """2進の多項式の余り（形式の情報・型番の情報の確かめに使う）"""
    d = gen.bit_length() - 1
    for i in range(bits - 1, d - 1, -1):
        if value >> i & 1:
            value ^= gen << (i - d)
    return value


FORMATS = {}
for x in range(32):
    FORMATS[(x << 10 | poly_rem(x << 10, 15, 0b10100110111)) ^ 0b101010000010010] = x


def gf_mul(a, b):
    r = 0
    while b:
        if b & 1:
            r ^= a
        a <<= 1
        if a & 256:
            a ^= 0x11D
        b >>= 1
    return r


def syndromes(block, n):
    """かたまり1つに誤りがなければ、全部 0"""
    out, x = [], 1
    for _ in range(n):
        s = 0
        for c in block:
            s = gf_mul(s, x) ^ c
        out.append(s)
        x = gf_mul(x, 2)
    return out


def runs(line):
    """同じ色が続く長さの並び [(始まり, 長さ, 黒か)]"""
    cut = np.flatnonzero(np.diff(line.astype(np.int8))) + 1
    st = np.concatenate([[0], cut])
    ln = np.diff(np.concatenate([st, [len(line)]]))
    return [(int(s), int(l), bool(line[s])) for s, l in zip(st, ln)]


def finder_hits(line):
    """黒白黒白黒が 1:1:3:1:1 に並ぶ所の (中心, 1つ分の大きさ)"""
    r, out = runs(line), []
    for i in range(len(r) - 4):
        if not r[i][2]:
            continue
        w = [x[1] for x in r[i:i + 5]]
        u = sum(w) / 7
        if u < 1.5 or any(abs(a - b * u) > u * 0.5 for a, b in zip(w, (1, 1, 3, 1, 1))):
            continue
        out.append((r[i][0] + sum(w) / 2, u))
    return out


def finders(img):
    """四隅の印の中心 [(y, x, 1つ分の大きさ)]"""
    pts = []
    for y in range(img.shape[0]):
        for x, u in finder_hits(img[y]):
            for y2, u2 in finder_hits(img[:, int(x)]):
                if abs(y2 - y) <= u * 1.6 and abs(u2 - u) <= u * 0.4:
                    pts.append((y2, x, (u + u2) / 2))
    groups = []
    for p in pts:
        for g in groups:
            if abs(g[0][0] - p[0]) < p[2] * 3 and abs(g[0][1] - p[1]) < p[2] * 3:
                g.append(p)
                break
        else:
            groups.append([p])
    return [tuple(float(np.mean([q[i] for q in g])) for i in range(3)) for g in groups if len(g) >= 3]


def grid(img):
    """画像から、黒なら 1 の升目を取り出す"""
    f = finders(img)
    for a in f:                      # a＝左上
        for b in f:                  # b＝右上
            for c in f:              # c＝左下
                u = a[2]
                if b[1] - a[1] < u * 10 or c[0] - a[0] < u * 10 or abs(a[0] - b[0]) > u or abs(a[1] - c[1]) > u:
                    continue
                if abs((b[1] - a[1]) - (c[0] - a[0])) > u * 2:
                    continue
                n = round((b[1] - a[1]) / u) + 7
                n = 17 + 4 * round((n - 17) / 4)
                if not 21 <= n <= 57:
                    continue
                w, h = (b[1] - a[1]) / (n - 7), (c[0] - a[0]) / (n - 7)
                x0, y0 = a[1] - 3.5 * w, a[0] - 3.5 * h
                return [[int(img[int(y0 + (r + .5) * h), int(x0 + (k + .5) * w)]) for k in range(n)] for r in range(n)], w
    raise SystemExit("NG QRコードが見つかりません（四隅の印: %d個）" % len(f))


def decode(m):
    n = len(m)
    v = (n - 17) // 4
    # 形式の情報（2か所に同じものがある）
    p1 = [m[8][c] for c in (0, 1, 2, 3, 4, 5, 7, 8)] + [m[r][8] for r in (7, 5, 4, 3, 2, 1, 0)]
    p2 = [m[r][8] for r in range(n - 1, n - 8, -1)] + [m[8][c] for c in range(n - 8, n)]
    b1, b2 = (int("".join(map(str, p)), 2) for p in (p1, p2))
    if b1 != b2 or b1 not in FORMATS:
        raise SystemExit("NG 形式の情報が読めません %s %s" % (bin(b1), bin(b2)))
    lv, mask = LEVEL[FORMATS[b1] >> 3], FORMATS[b1] & 7
    if m[n - 8][8] != 1:
        raise SystemExit("NG いつも黒の升が白です")
    # 模様の升（データの入らない所）
    fn = [[False] * n for _ in range(n)]
    for r in range(n):
        for c in range(n):
            if (r < 9 and c < 9) or (r < 9 and c >= n - 8) or (r >= n - 8 and c < 9) or r == 6 or c == 6:
                fn[r][c] = True
            if v >= 7 and ((r < 6 and n - 11 <= c < n - 8) or (c < 6 and n - 11 <= r < n - 8)):
                fn[r][c] = True
    al = ALIGN[v - 1]
    for y in al:
        for x in al:
            if (y, x) in ((6, 6), (6, al[-1]), (al[-1], 6)):
                continue
            for r in range(y - 2, y + 3):
                for c in range(x - 2, x + 3):
                    fn[r][c] = True
                    if m[r][c] != (max(abs(r - y), abs(c - x)) != 1):
                        raise SystemExit("NG 位置合わせの模様が違います")
    for i in range(8, n - 8):
        if m[6][i] != (i % 2 == 0) or m[i][6] != (i % 2 == 0):
            raise SystemExit("NG 目盛りの列が違います")
    if v >= 7:
        a = sum(m[i // 3][n - 11 + i % 3] << i for i in range(18))
        b = sum(m[n - 11 + i % 3][i // 3] << i for i in range(18))
        if a != b or a >> 12 != v or poly_rem(a, 18, 0b1111100100101):
            raise SystemExit("NG 型番の情報が違います")
    conds = [lambda i, j: (i + j) % 2, lambda i, j: i % 2, lambda i, j: j % 3, lambda i, j: (i + j) % 3,
             lambda i, j: (i // 2 + j // 3) % 2, lambda i, j: (i * j) % 2 + (i * j) % 3,
             lambda i, j: ((i * j) % 2 + (i * j) % 3) % 2, lambda i, j: ((i + j) % 2 + (i * j) % 3) % 2]
    bits, c, up = [], n - 1, True
    while c > 0:
        if c == 6:
            c -= 1
        for r in (range(n - 1, -1, -1) if up else range(n)):
            for k in (c, c - 1):
                if not fn[r][k]:
                    bits.append(m[r][k] ^ (conds[mask](r, k) == 0))
        up = not up
        c -= 2
    words = [int("".join(str(int(b)) for b in bits[i:i + 8]), 2) for i in range(0, TOTAL[v - 1] * 8, 8)]
    # 互い違いに並んだ語を、かたまりへ戻す
    e, nb = ECC[lv][v - 1], BLOCKS[lv][v - 1]
    cap = TOTAL[v - 1] - e * nb
    size = [cap // nb + (1 if i >= nb - cap % nb else 0) for i in range(nb)]
    blocks, it = [[] for _ in range(nb)], iter(words)
    for i in range(max(size)):
        for k in range(nb):
            if i < size[k]:
                blocks[k].append(next(it))
    eccs = [[] for _ in range(nb)]
    for i in range(e):
        for k in range(nb):
            eccs[k].append(next(it))
    bad = [k for k in range(nb) if any(syndromes(blocks[k] + eccs[k], e))]
    if bad:
        raise SystemExit("NG 誤りあり（かたまり %s）" % bad)
    data = "".join(format(w, "08b") for b in blocks for w in b)
    pos, out = 0, b""

    def take(k):
        nonlocal pos
        x = int(data[pos:pos + k], 2)
        pos += k
        return x
    while pos + 4 <= len(data):
        t = take(4)
        if t == 0:
            break
        if t == 4:
            out += bytes(take(8) for _ in range(take(8 if v < 10 else 16)))
        elif t == 2:
            k = take(9 if v < 10 else 11)
            for _ in range(k // 2):
                x = take(11)
                out += (ALNUM[x // 45] + ALNUM[x % 45]).encode()
            if k % 2:
                out += ALNUM[take(6)].encode()
        elif t == 1:
            k = take(10 if v < 10 else 12)
            for _ in range(k // 3):
                out += b"%03d" % take(10)
            if k % 3:
                out += b"%0*d" % (k % 3, take(4 if k % 3 == 1 else 7))
        else:
            raise SystemExit("NG 知らない方式 %d" % t)
    return out.decode("utf-8"), v, lv, mask


def read_png(path):
    a = np.asarray(Image.open(path).convert("L"))
    m, u = grid(a < 128)
    return decode(m) + (u,)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__ or "使い方: python kai/tools/qr_check.py <画像.png> [あるはずの文字]")
    text, v, lv, mask, u = read_png(Path(sys.argv[1]))
    print("読めた文字: %s（型番 %d・誤り訂正 %s・色の入れ替え方 %d・1つ分 %.1fpx）" % (text, v, lv, mask, u))
    if len(sys.argv) > 2:
        print("OK" if text == sys.argv[2] else "NG 違う文字です")
        sys.exit(0 if text == sys.argv[2] else 1)
