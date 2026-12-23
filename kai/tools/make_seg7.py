# -*- coding: utf-8 -*-
"""卓の点数表示と同じ形（7つの棒）の数字フォント seg7 を作り、kai/theme/led.css の @font-face の1行に埋め込む（base64。外から読まない）。
字は 0〜9 と + - − . , : 空白だけ。ほかの字は、CSS の font-family の後ろに書いた字体で出る。棒の形はこのファイルで決める（よそのフォントは使わない）。
棒の太さ（T）・幅（W）・傾き（SLANT）を変えたときだけ流す:
  python kai/tools/make_seg7.py"""
import base64, math, re, struct, sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
EM, H, W, T, GAP, ADV, SLANT = 1000, 800, 470, 132, 6, 588, math.tan(math.radians(6))
X0 = 38
SEG = {"0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg"}


def hbar(x1, x2, y):
    t = T / 2
    return [(x1 + GAP, y), (x1 + GAP + t, y + t), (x2 - GAP - t, y + t), (x2 - GAP, y), (x2 - GAP - t, y - t), (x1 + GAP + t, y - t)]


def vbar(x, y1, y2):
    t = T / 2
    return [(x, y1 + GAP), (x - t, y1 + GAP + t), (x - t, y2 - GAP - t), (x, y2 - GAP), (x + t, y2 - GAP - t), (x + t, y1 + GAP + t)]


t = T / 2
L, R, B, M, U = X0 + t, X0 + W - t, t, H / 2, H - t
BARS = {"a": hbar(L, R, U), "g": hbar(L, R, M), "d": hbar(L, R, B), "f": vbar(L, M, U), "b": vbar(R, M, U), "e": vbar(L, B, M), "c": vbar(R, B, M)}


def box(x, y, w, h):
    return [(x, y), (x, y + h), (x + w, y + h), (x + w, y)]


cx = X0 + W / 2
GLYPHS = [(".notdef", None, [box(60, 0, 380, H)], 500), (" ", 0x20, [], 300)]
for d, s in SEG.items():
    GLYPHS.append((d, ord(d), [BARS[c] for c in s], ADV))
minus = [hbar(L, R, M)]
arm = (R - L) / 2
plus = [hbar(L, R, M), box(cx - t * .82, M + t + GAP, t * 1.64, arm - t), box(cx - t * .82, M - arm + 0, t * 1.64, arm - t - GAP)]
dot = T * 1.02
GLYPHS += [("-", 0x2D, minus, ADV), ("minus", 0x2212, minus, ADV), ("+", 0x2B, plus, ADV), (".", 0x2E, [box(34, 0, dot, dot)], 170), (",", 0x2C, [box(34, 0, dot, dot), box(34 + dot * .35, -80, dot * .55, 72)], 170),
           (":", 0x3A, [box(46, H * .2, dot, dot), box(46, H * .62, dot, dot)], 195)]


def slanted(cs, up):
    return [[(round(x + (y * SLANT if up else 0)), round(y)) for x, y in c] for c in cs]


glyf, loca, hmtx, boxes, maxp, maxc = b"", [0], b"", [], 0, 0
for name, code, cs, adv in GLYPHS:
    cs = slanted(cs, name not in (".notdef",))
    if cs:
        xs = [p[0] for c in cs for p in c]
        ys = [p[1] for c in cs for p in c]
        bb = (min(xs), min(ys), max(xs), max(ys))
        pts = [p for c in cs for p in c]
        ends, n = [], -1
        for c in cs:
            n += len(c)
            ends.append(n)
        g = struct.pack(">hhhhh", len(cs), *bb) + b"".join(struct.pack(">H", e) for e in ends) + struct.pack(">H", 0) + b"\x01" * len(pts)
        px = py = 0
        dx, dy = b"", b""
        for x, y in pts:
            dx += struct.pack(">h", x - px)
            dy += struct.pack(">h", y - py)
            px, py = x, y
        g += dx + dy
        g += b"\0" * (-len(g) % 4)
        maxp, maxc = max(maxp, len(pts)), max(maxc, len(cs))
    else:
        g, bb = b"", (0, 0, 0, 0)
    glyf += g
    loca.append(len(glyf))
    boxes.append(bb)
    hmtx += struct.pack(">Hh", adv, bb[0])
N = len(GLYPHS)
XMIN, YMIN, XMAX, YMAX = min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)
ASC, DESC = 900, -200
head = struct.pack(">IIIIHHqqhhhhHHhhh", 0x00010000, 0x00010000, 0, 0x5F0F3CF5, 0x000B, EM, 3870000000, 3870000000, XMIN, YMIN, XMAX, YMAX, 0, 8, 2, 1, 0)
hhea = struct.pack(">IhhhHhhhhhhhhhhhH", 0x00010000, ASC, DESC, 0, max(g[3] for g in GLYPHS), 0, 0, XMAX, 1, 0, 0, 0, 0, 0, 0, 0, N)
maxpt = struct.pack(">IHHHHHHHHHHHHHH", 0x00010000, N, maxp, maxc, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)
codes = sorted((c, i) for i, (_, c, _, _) in enumerate(GLYPHS) if c is not None)
segs = []
for c, i in codes:
    if segs and segs[-1][1] == c - 1 and segs[-1][2] + (c - segs[-1][0]) == i:
        segs[-1][1] = c
    else:
        segs.append([c, c, i])
segs.append([0xFFFF, 0xFFFF, 0])
sc = len(segs)
sr = 2 * 2 ** int(math.log2(sc))
sub = struct.pack(">HHHHHHH", 4, 16 + 8 * sc, 0, sc * 2, sr, int(math.log2(sc)), sc * 2 - sr)
sub += b"".join(struct.pack(">H", s[1]) for s in segs) + b"\0\0" + b"".join(struct.pack(">H", s[0]) for s in segs)
sub += b"".join(struct.pack(">H", (s[2] - s[0]) & 0xFFFF if s[0] != 0xFFFF else 1) for s in segs) + b"\0\0" * sc
cmap = struct.pack(">HHHHI", 0, 1, 3, 1, 12) + sub
os2 = struct.pack(">HhHHHhhhhhhhhhhh", 4, ADV, 700, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0) + b"\0" * 10 + struct.pack(">IIII", 1, 0, 0, 0) + b"NONE"
os2 += struct.pack(">HHHhhhHHIIhhHHH", 0x40, 0x20, 0x2212, ASC, DESC, 0, ASC, -DESC, 1, 0, H, H, 0, 0x20, 1)
recs, strs = [], b""
for nid, s in ((1, "Kai Seg7"), (2, "Regular"), (3, "Kai Seg7 1.0"), (4, "Kai Seg7"), (6, "KaiSeg7-Regular")):
    b = s.encode("utf-16-be")
    recs.append(struct.pack(">HHHHHH", 3, 1, 0x409, nid, len(b), len(strs)))
    strs += b
name = struct.pack(">HHH", 0, len(recs), 6 + 12 * len(recs)) + b"".join(recs) + strs
post = struct.pack(">IIhhIIIII", 0x00030000, 0, -100, 50, 0, 0, 0, 0, 0)
tables = {b"OS/2": os2, b"cmap": cmap, b"glyf": glyf, b"head": head, b"hhea": hhea, b"hmtx": hmtx, b"loca": b"".join(struct.pack(">I", x) for x in loca), b"maxp": maxpt, b"name": name, b"post": post}


def csum(b):
    b += b"\0" * (-len(b) % 4)
    return sum(struct.unpack(">%dI" % (len(b) // 4), b)) & 0xFFFFFFFF


nt = len(tables)
es = int(math.log2(nt))
font = struct.pack(">IHHHH", 0x00010000, nt, 16 * 2 ** es, es, nt * 16 - 16 * 2 ** es)
off, body, ho = 12 + 16 * nt, b"", 0
for tag in sorted(tables):
    b = tables[tag]
    font += tag + struct.pack(">III", csum(b), off + len(body), len(b))
    if tag == b"head":
        ho = off + len(body)
    body += b + b"\0" * (-len(b) % 4)
font += body
font = font[:ho + 8] + struct.pack(">I", (0xB1B0AFBA - csum(font)) & 0xFFFFFFFF) + font[ho + 12:]
b64 = base64.b64encode(font).decode()
# font-weight:100 900 … 太字の指定でも、この字は棒をにじませて太らせない（後ろに続く「位」「点」などは、ふつうに太字になる）
line = "@font-face{font-family:seg7;font-weight:100 900;src:url(data:font/ttf;base64," + b64 + ") format('truetype');unicode-range:U+0020,U+002B-002E,U+0030-003A,U+2212}"
css = Path(__file__).resolve().parents[1] / "theme/led.css"
old = css.read_text(encoding="utf-8")
new, n = re.subn(r"^@font-face\{font-family:seg7;.*$", lambda m: line, old, flags=re.M)
if n != 1:
    raise SystemExit(f"led.css の seg7 の行が {n} 行ある（1行だけのはず）")
css.write_text(new, encoding="utf-8", newline="\n")
print("OK", len(font), "バイト・base64", len(b64), "字・字の数", N, "・変わりなし" if new == old else "・led.css を書いた")
