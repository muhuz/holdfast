"""Generates the 16x16 pixel-art card images in public/art/.

Run:  python3 tools/make_art.py      (needs Pillow: pip install pillow)
Each sprite is a 16x16 grid of palette letters ('.' = transparent).
Edit a grid or palette colour and re-run to change the art.
"""
import math, os, sys
from PIL import Image

PAL = {
    'k': (43, 29, 20), 'w': (246, 242, 232), 'W': (205, 200, 188),
    'y': (242, 201, 76), 'Y': (184, 134, 11), 'o': (230, 126, 34),
    'r': (200, 55, 45), 'R': (125, 36, 28), 'g': (160, 166, 172), 'G': (95, 99, 104),
    's': (222, 226, 231), 'b': (139, 90, 43), 'B': (92, 58, 26), 'n': (88, 178, 90),
    'N': (46, 125, 50), 'l': (74, 144, 217), 'L': (31, 78, 140), 'p': (160, 90, 200),
    'P': (91, 44, 111), 'c': (205, 120, 55), 'C': (138, 75, 28), 't': (232, 190, 140),
    'T': (190, 140, 95), 'm': (158, 208, 240), 'd': (40, 40, 48),
}

def blank():
    return [['.'] * 16 for _ in range(16)]

def grid(rows):
    assert len(rows) == 16, f'{len(rows)} rows'
    for r in rows:
        assert len(r) == 16, f'bad row {r!r} ({len(r)})'
    return [list(r) for r in rows]

def put(g, x, y, c):
    if 0 <= x < 16 and 0 <= y < 16:
        g[y][x] = c

def rect(g, x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(g, x, y, c)

def disc(g, cx, cy, r, c):
    for y in range(16):
        for x in range(16):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                g[y][x] = c

def line(g, x0, y0, x1, y1, c):
    n = int(round(max(abs(x1 - x0), abs(y1 - y0), 1)))
    for i in range(n + 1):
        put(g, round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n), c)

def recolor(g, mapping):
    return [[mapping.get(ch, ch) for ch in row] for row in g]

def copy(g):
    return [row[:] for row in g]

def outline(g, c='k'):
    """Give every shape a 1px dark outline."""
    out = [row[:] for row in g]
    for y in range(16):
        for x in range(16):
            if g[y][x] != '.':
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < 16 and 0 <= ny < 16 and g[ny][nx] not in ('.', c):
                    out[y][x] = c
                    break
    return out

DIGITS = {
    1: [' x ', 'xx ', ' x ', ' x ', 'xxx'],
    2: ['xx ', '  x', ' x ', 'x  ', 'xxx'],
    3: ['xx ', '  x', ' x ', '  x', 'xx '],
    5: ['xxx', 'x  ', 'xx ', '  x', 'xx '],
    6: [' xx', 'x  ', 'xx ', 'x x', ' x '],
}

def coin(fill, dark, shine, value):
    g = blank()
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5)
            if d <= 6.4:
                g[y][x] = fill
            if 4.3 < d <= 5.2:
                g[y][x] = dark
    for x, y in ((4, 5), (5, 4), (6, 3), (4, 6)):
        put(g, x, y, shine)
    for dy, row in enumerate(DIGITS[value]):
        for dx, ch in enumerate(row):
            if ch == 'x':
                put(g, 6 + dx, 5 + dy, dark)
    return outline(g)

ART = {}
ART['Copper'] = coin('c', 'C', 'y', 1)
ART['Silver'] = coin('s', 'G', 'w', 2)
ART['Gold'] = coin('y', 'Y', 'w', 3)

ART['Estate'] = grid([
    "................",
    ".......kk.......",
    "......krrk......",
    ".....krrrrk.....",
    "....krrrrrrk....",
    "...krrrrrrrrk...",
    "..krrrrrrrrrrk..",
    ".kkkkkkkkkkkkkk.",
    "..kttttttttttk..",
    "..ktlltttbbbtk..",
    "..ktlltttbbbtk..",
    "..kttttttbbbtk..",
    "..kttttttbbbtk..",
    "..kkkkkkkkkkkk..",
    "nnnnnnnnnnnnnnnn",
    "NNNNNNNNNNNNNNNN",
])
ART['Duchy'] = grid([
    "..k..........k..",
    ".klk........klk.",
    ".klk........klk.",
    "klllk..kk..klllk",
    "kkkkk.kLLk.kkkkk",
    "ktttkkLLLLkktttk",
    "ktltkLLLLLLktltk",
    "ktttkkkkkkkktttk",
    "ktltkttttttktltk",
    "ktttktlttltktttk",
    "ktltkttttttktltk",
    "ktttkttbbttktttk",
    "ktttkttbbttktttk",
    "kkkkkkkkkkkkkkkk",
    "nnnnnnnnnnnnnnnn",
    "NNNNNNNNNNNNNNNN",
])
ART['Province'] = grid([
    "..krr.......krr.",
    "..krr.......krr.",
    "..k.........k...",
    "kgkgk......kgkgk",
    "kgggk......kgggk",
    "kgggkkgkkgkkgggk",
    "kgGgkggggggkgGgk",
    "kgggkggggggkgggk",
    "kgGgkgggGggkgGgk",
    "kgggkggkkggkgggk",
    "kgggkgkBBkgkgggk",
    "kgggkgkBBkgkgggk",
    "kgggkgkBBkgkgggk",
    "kkkkkkkkkkkkkkkk",
    "nnnnnnnnnnnnnnnn",
    "NNNNNNNNNNNNNNNN",
])
ART['Curse'] = grid([
    "................",
    "....kkkkkkkk....",
    "...kwwwwwwwwk...",
    "..kwwwwwwwwwwk..",
    "..kwwwwwwwwwwk..",
    "..kwkkkwwkkkwk..",
    "..kwkpkwwkpkwk..",
    "..kwkkkwwkkkwk..",
    "..kwwwwkkwwwwk..",
    "...kwwwwwwwwk...",
    "....kwkwkwkk....",
    "....kwwwwwwk....",
    ".....kkkkkk.....",
    "...p..p..p..p...",
    "..p..p..p..p..p.",
    "................",
])
ART['Sifter'] = grid([
    "................",
    "....y..y.y......",
    "...yyyyyyyyy....",
    ".kkkkkkkkkkkkkk.",
    ".kbbbbbbbbbbbbk.",
    ".kBBBBBBBBBBBBk.",
    "..kgkgkgkgkgkk..",
    "...kgkgkgkgkk...",
    "....y....y......",
    "......y.....y...",
    "...y....y.......",
    "........y...y...",
    "....y...........",
    "..........y.....",
    "......y.........",
    "................",
])
ART['Hermitage'] = grid([
    "........y.......",
    ".......yyy......",
    ".......yoy......",
    "........o.......",
    "........k.......",
    "......kwwwk.....",
    "......kwwWk.....",
    "......kwwWk.....",
    "......kwwWk.....",
    "......kwwWk.....",
    "......kwwWk.....",
    "....kkkkkkkkk...",
    "...kYyyyyyyyYk..",
    "....kkkkkkkkk...",
    "................",
    "................",
])
ART['Palisade'] = grid([
    "................",
    ".kk..kk..kk..kk.",
    "kbbkkbbkkbbkkbbk",
    "kbBkkbBkkbBkkbBk",
    "kbBkkbBkkbBkkbBk",
    "kkkkkkkkkkkkkkkk",
    "kTTTTTTTTTTTTTTk",
    "kkkkkkkkkkkkkkkk",
    "kbBkkbBkkbBkkbBk",
    "kbBkkbBkkbBkkbBk",
    "kbBkkbBkkbBkkbBk",
    "kbBkkbBkkbBkkbBk",
    "kbBkkbBkkbBkkbBk",
    "kkkkkkkkkkkkkkkk",
    "nnnnnnnnnnnnnnnn",
    "NNNNNNNNNNNNNNNN",
])
ART['Waystation'] = grid([
    "................",
    ".......kbk......",
    "..kkkkkkkkkk....",
    "..kttttttttTk...",
    "..kttttttttTTk..",
    "..kttttttttTk...",
    "..kkkkkkkkkk....",
    "....kkkkkkkkkk..",
    "...kTttttttttk..",
    "..kTTttttttttk..",
    "...kTttttttttk..",
    "....kkkkkkkkkk..",
    ".......kbk......",
    ".......kbk......",
    "nnnnnnnnnnnnnnnn",
    "NNNNNNNNNNNNNNNN",
])
ART['Carpenter'] = grid([
    "................",
    "................",
    "..kkkkkkkkkkkk..",
    ".kssssssssssssk.",
    ".kssssssssssggk.",
    "..kkkkkbbkkkkk..",
    "......kbBk......",
    "......kbBk......",
    "......kbBk......",
    "......kbBk......",
    "......kbBk......",
    "......kbBk......",
    "......kbBk......",
    "......kbBk......",
    "......kkkk......",
    "................",
])
ART['Forge'] = grid([
    "................",
    ".....y...y......",
    "...o..yoy..o....",
    "......yoy.......",
    "....y..y..y.....",
    "......oooo......",
    "..kkkkkkkkkkkkk.",
    "kkggggggggggggk.",
    ".kkkGGGGGGGGGk..",
    ".....kGGGGGGk...",
    ".....kGGGGGGk...",
    "....kGGGGGGGGk..",
    "...kGGGGGGGGGGk.",
    "...kkkkkkkkkkkk.",
    "................",
    "................",
])
ART['Pawnbroker'] = grid([
    "................",
    ".....kb..bk.....",
    "......kbbk......",
    ".......kk.......",
    "......kyyk......",
    ".....kbbbbk.....",
    "....kbbbbbbk....",
    "...kbbbbbbbbk...",
    "..kbbbbbbbbbBk..",
    "..kbbbbyyybbBk..",
    "..kbbbbybbbbBk..",
    "..kbbbbyyybbBk..",
    "..kbbbbbbybbBk..",
    "..kbbbbyyybbBk..",
    "...kkkkkkkkkk...",
    "................",
])

# ---- code-drawn sprites ----
def raiders():
    g = blank()
    for t in range(1, 10):
        put(g, t, t, 's'); put(g, t + 1, t, 'g')
        put(g, 15 - t, t, 's'); put(g, 14 - t, t, 'g')
    for x, y in ((12, 9), (9, 12), (11, 10), (10, 11)):
        put(g, x, y, 'y')
    for x, y in ((3, 9), (6, 12), (4, 10), (5, 11)):
        put(g, x, y, 'y')
    for t in (11, 12):
        put(g, t, t, 'b'); put(g, 15 - t, t, 'b')
    put(g, 13, 13, 'y'); put(g, 2, 13, 'y')
    return outline(g)

def lumber():
    g = blank()
    def log(x, y):
        disc(g, x + 2.5, y + 2.5, 2.9, 't')
        disc(g, x + 2.5, y + 2.5, 1.6, 'T')
        put(g, x + 2, y + 2, 'b'); put(g, x + 3, y + 3, 'b')
    log(1, 9); log(9, 9); log(5, 4)
    g = outline(g)
    # axe stuck in the top log
    for x, y in ((11, 1), (12, 1), (12, 2), (13, 2), (11, 2)):
        put(g, x, y, 's')
    for x, y in ((10, 3), (9, 4)):
        put(g, x, y, 'b')
    return outline(g)

def renovate():
    g = blank()
    for y in range(6, 16):
        for x in range(16):
            row = (y - 6) // 3
            mortar = (y - 6) % 3 == 2 or (x + (2 if row % 2 else 0)) % 5 == 4
            g[y][x] = 'W' if mortar else ('r' if (x + y) % 7 else 'R')
    rect(g, 10, 6, 15, 8, '.')  # a missing brick being replaced
    # trowel
    for x, y in ((3, 1), (4, 1), (2, 2), (3, 2), (4, 2), (5, 2), (3, 3), (4, 3)):
        put(g, x, y, 's')
    for x, y in ((5, 3), (6, 3), (7, 4), (8, 4)):
        put(g, x, y, 'b')
    return outline(g)

def encore():
    g = blank()
    rect(g, 0, 0, 15, 1, 'y')
    for x in range(0, 16, 3):
        put(g, x, 2, 'Y'); put(g, x + 1, 2, 'Y')
    for y in range(3, 16):
        w = 4 if y < 12 else 5
        for x in range(w):
            g[y][x] = 'R' if x % 2 else 'r'
            g[y][15 - x] = 'R' if x % 2 else 'r'
    rect(g, 5, 14, 10, 15, 'b')
    for x, y in ((7, 6), (8, 6), (6, 7), (7, 7), (8, 7), (9, 7), (7, 8), (8, 8), (6, 9), (9, 9)):
        put(g, x, y, 'y')
    put(g, 7, 5, 'w'); put(g, 8, 5, 'w')
    return g

def tax():
    g = blank()
    rect(g, 3, 2, 12, 13, 'w')
    rect(g, 2, 1, 13, 2, 't'); rect(g, 2, 13, 13, 14, 't')
    for y in (5, 7, 9):
        rect(g, 5, y, 10, y, 'G')
    rect(g, 5, 11, 7, 11, 'G')
    disc(g, 10.5, 11, 1.6, 'r')
    put(g, 10, 10, 'R')
    return outline(g)

def orchard():
    g = blank()
    disc(g, 7.5, 6, 5.8, 'n')
    for y in range(7, 12):
        for x in range(16):
            if g[y][x] == 'n' and (x + y) % 3 == 0:
                g[y][x] = 'N'
    rect(g, 7, 11, 8, 14, 'b')
    for x, y in ((4, 4), (10, 3), (6, 8), (11, 7), (3, 7), (8, 5)):
        put(g, x, y, 'r')
    g = outline(g)
    rect(g, 0, 15, 15, 15, 'N')
    return g

def tradefair():
    g = blank()
    for y in range(3, 9):
        half = (y - 2)
        for x in range(8 - half - 1, 8 + half + 1):
            g[y][x] = 'r' if (x // 2) % 2 else 'w'
    for y in range(9, 15):
        for x in range(2, 14):
            g[y][x] = 'r' if (x // 2) % 2 else 'w'
    rect(g, 7, 11, 8, 14, 'd')
    put(g, 7, 1, 'b'); put(g, 7, 2, 'b'); put(g, 8, 0, 'l'); put(g, 9, 0, 'l'); put(g, 8, 1, 'l')
    return outline(g)

def study():
    g = blank()
    for x in range(1, 15):
        dip = 1 if x in (7, 8) else 0
        for y in range(4 + dip, 12):
            g[y][x] = 'w'
    for y in (6, 8, 10):
        rect(g, 2, y, 5, y, 'G'); rect(g, 10, y, 13, y, 'G')
    rect(g, 0, 12, 15, 12, 'L')
    rect(g, 7, 5, 8, 12, 'W')
    g = outline(g)
    return g

def carnival():
    g = blank()
    disc(g, 4, 4, 2.8, 'r'); disc(g, 11, 4, 2.8, 'l'); disc(g, 7.5, 7, 2.8, 'y')
    put(g, 3, 3, 'w'); put(g, 10, 3, 'w'); put(g, 7, 6, 'w')
    g = outline(g)
    for x, y in ((4, 8), (5, 9), (6, 10), (11, 8), (10, 9), (9, 10), (7, 11), (8, 11), (7, 12), (7, 13), (7, 14)):
        put(g, x, y, 'G')
    return g

def council():
    g = blank()
    for y in range(1, 5):
        half = y * 2
        for x in range(8 - half, 8 + half):
            g[y][x] = 'w'
    rect(g, 1, 5, 14, 5, 'W')
    for x in (2, 5, 9, 12):
        rect(g, x, 6, x + 1, 12, 'w')
    rect(g, 1, 13, 14, 13, 'W'); rect(g, 0, 14, 15, 14, 'g')
    put(g, 7, 3, 'y'); put(g, 8, 3, 'y')
    return outline(g)

def hexer():
    g = blank()
    disc(g, 7.5, 10, 5.2, 'G')
    rect(g, 2, 5, 13, 6, 'G')
    rect(g, 3, 6, 12, 6, 'n')
    for x, y in ((5, 3), (9, 2), (7, 4), (11, 3)):
        put(g, x, y, 'n')
    put(g, 6, 1, 'p'); put(g, 10, 0, 'p')
    rect(g, 3, 15, 4, 15, 'G'); rect(g, 11, 15, 12, 15, 'G')
    g = outline(g)
    for x in range(4, 12):
        put(g, x, 9, 'd') if x % 3 == 0 else None
    return g

def smelter():
    g = blank()
    rect(g, 1, 3, 14, 15, 'g')
    rect(g, 10, 0, 12, 3, 'G')
    for y in range(3, 16):
        for x in range(1, 15):
            if y % 3 == 0 or ((x + (y // 3) * 2) % 4 == 0 and y % 3 != 0):
                g[y][x] = 'G'
    for y in range(7, 15):
        for x in range(4, 12):
            if y > 8 or 5 <= x <= 10:
                g[y][x] = 'd'
    for x, y in ((6, 13), (7, 12), (8, 11), (9, 13), (5, 14), (10, 14), (7, 14), (8, 14), (7, 13), (8, 13), (8, 12)):
        put(g, x, y, 'o')
    for x, y in ((7, 11), (8, 10), (6, 12), (9, 12)):
        put(g, x, y, 'y')
    put(g, 7, 14, 'r'); put(g, 9, 14, 'r')
    return outline(g)

def archive():
    g = blank()
    rect(g, 1, 0, 14, 15, 'b')
    rect(g, 2, 1, 13, 6, 'd'); rect(g, 2, 8, 13, 13, 'd')
    colors = 'rlnyprlny'
    for i, x in enumerate(range(2, 13, 1)):
        c = colors[i % len(colors)]
        top = 2 if i % 3 else 1
        rect(g, x, top, x, 6, c)
        top2 = 9 if i % 2 else 8
        rect(g, x, top2, x, 13, colors[(i + 4) % len(colors)])
    rect(g, 12, 8, 13, 13, 'd')
    put(g, 12, 13, 'r'); put(g, 13, 12, 'r'); put(g, 13, 13, 'r')
    rect(g, 1, 15, 14, 15, 'B')
    return outline(g)

def highwayman():
    g = blank()
    disc(g, 7.5, 9.5, 4.8, 't')
    rect(g, 3, 8, 12, 9, 'd')
    put(g, 5, 8, 'w'); put(g, 10, 8, 'w')
    rect(g, 6, 12, 9, 12, 'T')
    rect(g, 1, 4, 14, 5, 'd')
    rect(g, 4, 1, 11, 4, 'd')
    put(g, 3, 3, 'd'); put(g, 12, 3, 'd')
    rect(g, 4, 4, 11, 4, 'R')
    return outline(g)

def craftsman():
    g = blank()
    for y in range(16):
        for x in range(16):
            dx, dy = x - 7.5, y - 7.5
            r = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            tooth = (math.cos(ang * 8) > 0.35)
            if r <= 5.2 or (tooth and r <= 7.2):
                g[y][x] = 'y' if (dx + dy) < 2 else 'Y'
            if r <= 2.0:
                g[y][x] = '.'
    return outline(g)

ART['Raiders'] = raiders()
ART['Lumber Camp'] = lumber()
ART['Renovate'] = renovate()
ART['Encore'] = encore()
ART['Tax Collector'] = tax()
ART['Orchard'] = orchard()
ART['Trade Fair'] = tradefair()
ART['Study'] = study()
ART['Carnival'] = carnival()
ART['Council Hall'] = council()
ART['Hexer'] = hexer()
ART['Smelter'] = smelter()
ART['Archive'] = archive()
ART['Highwayman'] = highwayman()
ART['Master Craftsman'] = craftsman()


# ================= Gilded Halls =================
def p_hammerstone():
    g = blank()
    for y in range(11, 15):
        for x in range(2, 14):
            if (x - 7.5) ** 2 / 36 + (y - 13) ** 2 / 4 <= 1:
                g[y][x] = 'g' if y < 13 else 'G'
    line(g, 4, 11, 10, 5, 'b'); line(g, 5, 11, 11, 5, 'B')
    rect(g, 9, 1, 13, 4, 's'); rect(g, 12, 2, 13, 4, 'g')
    return outline(g)

def p_almoner():
    g = blank()
    for y in range(8, 13):
        half = 7 - (y - 8)
        rect(g, 8 - half, y, 7 + half, y, 'b')
    rect(g, 1, 8, 14, 8, 'B')
    disc(g, 5, 6, 1.6, 'y'); disc(g, 9, 5, 1.6, 'y'); disc(g, 7, 3, 1.6, 'y')
    put(g, 4, 5, 'w'); put(g, 8, 4, 'w')
    return outline(g)

def p_quack():
    g = blank()
    disc(g, 7.5, 10, 4.6, 'n')
    rect(g, 6, 2, 9, 6, 'w')
    rect(g, 6, 1, 9, 2, 'b')
    for x, y in ((5, 9), (9, 11), (7, 12), (10, 8)):
        put(g, x, y, 'N')
    put(g, 5, 8, 'w'); put(g, 4, 9, 'w')
    rect(g, 4, 11, 11, 11, 'N')
    return outline(g)

def p_boomtown():
    g = blank()
    for x0, h, c in ((0, 7, 't'), (4, 11, 'g'), (8, 9, 'T'), (12, 6, 'g')):
        rect(g, x0, 15 - h, x0 + 3, 14, c)
        for y in range(16 - h, 14, 2):
            put(g, x0 + 1, y, 'y'); put(g, x0 + 2, y, 'y') if (y + x0) % 4 else None
    put(g, 5, 3, 'r'); put(g, 5, 2, 'G')
    rect(g, 0, 15, 15, 15, 'G')
    return outline(g)

def p_bailiff():
    g = blank()
    rect(g, 3, 10, 9, 14, 'd'); rect(g, 4, 9, 8, 9, 'G')
    rect(g, 4, 11, 8, 13, 'L')
    line(g, 7, 9, 13, 1, 'w'); line(g, 8, 9, 14, 2, 'W'); line(g, 9, 6, 12, 2, 'w')
    put(g, 6, 10, 'k')
    return outline(g)

def chest(open_=False, coins=True):
    g = blank()
    rect(g, 2, 8, 13, 14, 'b')
    rect(g, 2, 10, 13, 10, 'Y'); rect(g, 2, 14, 13, 14, 'B')
    rect(g, 7, 9, 8, 11, 'y')
    if open_:
        rect(g, 2, 3, 13, 5, 'B'); rect(g, 2, 6, 13, 7, 'y')
        for x in (4, 7, 10):
            put(g, x, 6, 'w')
    else:
        rect(g, 2, 5, 13, 7, 'b'); rect(g, 3, 4, 12, 4, 'b'); rect(g, 6, 5, 9, 5, 'd')
        if coins:
            disc(g, 7.5, 1.8, 1.3, 'y')
    return outline(g)

def p_scrying():
    g = blank()
    disc(g, 7.5, 6.5, 5.3, 'l')
    disc(g, 8.5, 7.5, 3.0, 'm')
    put(g, 5, 4, 'w'); put(g, 6, 3, 'w'); put(g, 5, 5, 'w')
    for x, y in ((9, 7), (8, 8), (10, 6)):
        put(g, x, y, 'p')
    rect(g, 4, 12, 11, 13, 'Y'); rect(g, 3, 14, 12, 14, 'b')
    return outline(g)

def p_expansion():
    g = copy(ART['Estate'])
    for x, y in ((12, 1), (12, 2), (12, 3), (11, 2), (13, 2)):
        put(g, x, y, 'n')
    for x, y in ((11, 0), (12, 0), (13, 0), (10, 1), (14, 1), (10, 3), (14, 3), (11, 4), (12, 4), (13, 4), (10, 2), (14, 2), (11, 1), (13, 1), (11, 3), (13, 3)):
        if g[y][x] == '.':
            put(g, x, y, 'k')
    return g

def p_stockpile():
    g = blank()
    pos = [(3, 12), (7, 12), (11, 12), (5, 9), (9, 9), (7, 6), (13, 13), (1, 13)]
    for x, y in pos:
        disc(g, x + 0.5, y + 0.5, 1.9, 'y')
    g = outline(g)
    for x, y in pos:
        put(g, x, y, 'w')
    rect(g, 0, 15, 15, 15, 'Y')
    return g

def p_speculation():
    g = blank()
    rect(g, 1, 1, 14, 14, 'w')
    for y in (4, 8, 12):
        rect(g, 2, y, 13, y, 'W')
    line(g, 2, 12, 5, 9, 'n'); line(g, 5, 9, 8, 10, 'n'); line(g, 8, 10, 12, 4, 'n')
    put(g, 12, 3, 'N'); put(g, 11, 4, 'N'); put(g, 13, 4, 'N')
    return outline(g)

def p_tycoon():
    g = blank()
    rect(g, 4, 1, 11, 9, 'd')
    rect(g, 4, 8, 11, 9, 'r')
    rect(g, 1, 10, 14, 11, 'd')
    put(g, 5, 2, 'G'); put(g, 5, 3, 'G')
    disc(g, 11, 13.5, 1.6, 'y'); put(g, 11, 13, 'm')
    return outline(g)

def p_coinpress():
    g = blank()
    rect(g, 2, 13, 13, 14, 'G')
    rect(g, 2, 2, 3, 13, 'g'); rect(g, 12, 2, 13, 13, 'g')
    rect(g, 2, 1, 13, 2, 'G')
    rect(g, 7, 3, 8, 8, 's')
    rect(g, 4, 3, 11, 3, 'b')
    rect(g, 5, 9, 10, 9, 'G')
    disc(g, 7.5, 11.5, 1.8, 'y')
    return outline(g)

def p_ledger():
    g = blank()
    for y in range(2, 13):
        half = 1 + (y - 2) // 4
        rect(g, 8 - half, y, 7 + half, y, 'g')
    put(g, 7, 1, 'g'); put(g, 8, 1, 'g')
    for y in range(3, 12):
        put(g, 8 + (y - 2) // 4, y, 'G')
    rect(g, 3, 13, 12, 14, 'G')
    put(g, 7, 6, 'y'); put(g, 8, 6, 'y')
    return outline(g)

def p_hawker():
    g = blank()
    rect(g, 2, 6, 12, 10, 'b')
    rect(g, 3, 4, 11, 5, 't')
    disc(g, 4, 3.5, 1.4, 'r'); disc(g, 8, 3, 1.4, 'n'); disc(g, 10.5, 3.5, 1.2, 'y')
    line(g, 12, 8, 15, 6, 'B')
    disc(g, 4.5, 12, 2.3, 'G'); disc(g, 10.5, 12, 2.3, 'G')
    put(g, 4, 12, 'y'); put(g, 10, 12, 'y')
    return outline(g)

def p_stonepit():
    g = blank()
    for x0, y0, r in ((4, 12, 3.2), (10, 12, 3.5), (7, 9.5, 2.6)):
        disc(g, x0, y0, r, 'g')
    for x, y in ((3, 12), (10, 13), (7, 9), (11, 11)):
        put(g, x, y, 'G')
    line(g, 2, 7, 12, 1, 'b')
    for x, y in ((9, 0), (10, 0), (11, 1), (12, 2), (13, 3), (14, 4), (8, 1), (7, 1)):
        put(g, x, y, 's')
    return outline(g)

def p_mob():
    g = blank()
    line(g, 4, 5, 4, 15, 'b'); line(g, 11, 4, 11, 15, 'b')
    for x, y in ((4, 4), (3, 3), (4, 2), (5, 3), (4, 1), (3, 4), (5, 4)):
        put(g, x, y, 'o')
    put(g, 4, 3, 'y'); put(g, 4, 2, 'y'); put(g, 3, 2, 'r'); put(g, 5, 2, 'r')
    for x in (9, 11, 13):
        line(g, x, 1, x, 3, 's')
    rect(g, 9, 3, 13, 3, 's')
    return outline(g)

def p_diadem():
    g = blank()
    for x in range(1, 15):
        y = 11 - int(3 * math.sin(math.pi * (x - 1) / 13))
        rect(g, x, y, x, y + 2, 'y')
    for x, y in ((4, 6), (8, 4), (11, 6)):
        put(g, x, y, 'y'); put(g, x, y - 1, 'y')
    put(g, 7, 3, 'y'); put(g, 8, 3, 'y'); put(g, 7, 4, 'y')
    disc(g, 7.5, 6.5, 1.3, 'r'); put(g, 4, 8, 'l'); put(g, 11, 8, 'l')
    return outline(g)

def p_strongroom():
    g = blank()
    disc(g, 7.5, 7.5, 6.6, 'G')
    disc(g, 7.5, 7.5, 5.0, 'g')
    for a in range(0, 360, 60):
        line(g, 7.5, 7.5, round(7.5 + 4 * math.cos(math.radians(a))), round(7.5 + 4 * math.sin(math.radians(a))), 'G')
    disc(g, 7.5, 7.5, 1.4, 'y')
    for x, y in ((1, 5), (1, 10)):
        rect(g, x, y, x + 1, y + 1, 'd')
    return outline(g)

def p_beacon():
    g = blank()
    for y in range(5, 15):
        half = 2 + (y - 5) // 4
        rect(g, 8 - half, y, 7 + half, y, 'g' if y % 3 else 'G')
    rect(g, 4, 4, 11, 5, 'G')
    for x, y in ((6, 3), (7, 2), (8, 2), (9, 3), (7, 1), (8, 0), (7, 3), (8, 3)):
        put(g, x, y, 'o')
    put(g, 7, 2, 'y'); put(g, 8, 3, 'y')
    rect(g, 7, 9, 8, 11, 'd')
    return outline(g)

def p_mill():
    g = blank()
    for y in range(7, 15):
        half = 2 + (y - 7) // 3
        rect(g, 8 - half, y, 7 + half, y, 't')
    rect(g, 6, 5, 9, 6, 'R')
    rect(g, 7, 11, 8, 14, 'b')
    for (x0, y0, x1, y1) in ((7, 6, 2, 1), (8, 6, 13, 1), (7, 6, 2, 11), (8, 6, 13, 11)):
        line(g, x0, y0, x1, y1, 'w')
    put(g, 7, 6, 'G'); put(g, 8, 6, 'G')
    return outline(g)

ART['Platinum'] = coin('m', 'L', 'w', 5)
ART['Colony'] = recolor(ART['Province'], {'g': 'w', 'G': 'W', 'r': 'l', 'B': 'Y'})
ART['Hammerstone'] = p_hammerstone()
ART['Treasury'] = recolor(council(), {'w': 'y', 'W': 'Y', 'g': 'Y'})
ART['Almoner'] = p_almoner()
ART['Quack'] = p_quack()
ART['Boomtown'] = p_boomtown()
ART['Bailiff'] = p_bailiff()
ART['Tithe Box'] = chest(False)
ART['Scrying Orb'] = p_scrying()
ART['Expansion'] = p_expansion()
ART['Foundry'] = recolor(smelter(), {'g': 'r', 'G': 'R'})
ART['Bazaar Row'] = recolor(tradefair(), {'r': 'l', 'w': 'y'})
ART['Stockpile'] = p_stockpile()
ART['Speculation'] = p_speculation()
ART['Grand Encore'] = recolor(encore(), {'r': 'p', 'R': 'P'})
ART['Tycoon'] = p_tycoon()
ART['Coin Press'] = p_coinpress()
ART['Ledger'] = p_ledger()
ART['Hawker'] = p_hawker()
ART['Stone Pit'] = p_stonepit()
ART['Mob'] = p_mob()
ART['Diadem'] = p_diadem()
ART['Strongroom'] = p_strongroom()
ART['Plunder Chest'] = chest(True)
ART['Beacon Tower'] = p_beacon()
ART['Mill Village'] = p_mill()


# ================= Far Roads =================
def person(body='l', hat=None, hat2=None, face='t', extra=None):
    g = blank()
    disc(g, 7.5, 5, 3.1, face)
    put(g, 6, 5, 'd'); put(g, 9, 5, 'd'); put(g, 7, 7, 'T'); put(g, 8, 7, 'T')
    for y in range(9, 16):
        half = 3 + (y - 9) // 2
        rect(g, 8 - half, y, 7 + half, y, body)
    if hat:
        rect(g, 4, 1, 11, 2, hat); rect(g, 3, 3, 12, 3, hat2 or hat)
    if extra:
        extra(g)
    return outline(g)

def rat():
    g = blank()
    for y in range(7, 13):
        for x in range(2, 13):
            if ((x - 7.5) / 5.5) ** 2 + ((y - 10) / 3) ** 2 <= 1:
                g[y][x] = 'g'
    disc(g, 12, 8.5, 2.2, 'g'); put(g, 13, 8, 'd'); put(g, 14, 9, 't')
    disc(g, 11, 6, 1.2, 't')
    line(g, 2, 11, 0, 7, 't'); put(g, 0, 6, 't')
    rect(g, 4, 13, 4, 14, 'G'); rect(g, 10, 13, 10, 14, 'G')
    return outline(g)

def ship(sail='w', hull='b', flag='r', small=False):
    g = blank()
    rect(g, 0, 14, 15, 15, 'l'); put(g, 3, 14, 'm'); put(g, 10, 15, 'm')
    for y in range(10, 14):
        rect(g, 1 + (y - 10), y, 14 - (y - 10), y, hull)
    rect(g, 7, 2, 7, 10, 'B')
    for y in range(3, 9):
        rect(g, 8, y, 8 + (y - 2) if not small else 8 + (y - 2) // 2, y, sail)
        if not small: rect(g, 7 - (y - 2) // 2, y, 6, y, sail)
    put(g, 7, 1, flag); put(g, 8, 1, flag)
    return outline(g)

def shield(c='l', mark='y'):
    g = blank()
    for y in range(1, 15):
        half = 6 if y < 9 else 6 - (y - 8)
        if half > 0:
            rect(g, 8 - half, y, 7 + half, y, c)
    rect(g, 7, 3, 8, 12, mark); rect(g, 4, 6, 11, 7, mark)
    return outline(g)

def sword():
    g = blank()
    rect(g, 7, 1, 8, 10, 's'); put(g, 8, 1, 'w'); rect(g, 8, 2, 8, 10, 'g')
    rect(g, 4, 10, 11, 11, 'y'); rect(g, 7, 12, 8, 14, 'b'); rect(g, 7, 15, 8, 15, 'y')
    return outline(g)

def gem(c='p', d='P'):
    g = blank()
    line(g, 7, 0, 3, 4, 'y'); line(g, 8, 0, 12, 4, 'y')
    for y in range(5, 15):
        half = (y - 4) if y < 9 else 4 - (y - 9)
        if half >= 0:
            rect(g, 8 - half - 1, y, 7 + half + 1, y, c if (y < 9) else d)
    put(g, 6, 6, 'w'); put(g, 5, 7, 'w')
    return outline(g)

def bag(c='b', d='B', strap=True):
    g = blank()
    rect(g, 2, 6, 13, 14, c); rect(g, 2, 6, 13, 8, d); rect(g, 7, 8, 8, 9, 'y')
    if strap:
        line(g, 3, 6, 6, 1, 'B'); line(g, 12, 6, 9, 1, 'B'); rect(g, 6, 1, 9, 1, 'B')
    return outline(g)

def compass(rim='y'):
    g = blank()
    disc(g, 7.5, 7.5, 6.4, rim); disc(g, 7.5, 7.5, 5.0, 'w')
    line(g, 7, 3, 8, 7, 'r'); line(g, 8, 8, 7, 12, 'L'); put(g, 7, 7, 'G'); put(g, 8, 8, 'G')
    return outline(g)

def mirror():
    g = blank()
    for y in range(1, 12):
        for x in range(16):
            if ((x - 7.5) / 5) ** 2 + ((y - 6) / 5.5) ** 2 <= 1:
                g[y][x] = 'Y'
            if ((x - 7.5) / 3.8) ** 2 + ((y - 6) / 4.3) ** 2 <= 1:
                g[y][x] = 'm'
    put(g, 6, 3, 'w'); put(g, 5, 4, 'w')
    rect(g, 7, 12, 8, 15, 'Y')
    return outline(g)

def bird():
    g = blank()
    disc(g, 7, 8, 4, 'd'); disc(g, 10, 5, 2.4, 'd')
    put(g, 11, 4, 'w'); rect(g, 12, 5, 13, 5, 'y')
    line(g, 3, 9, 0, 12, 'd'); rect(g, 6, 12, 6, 14, 'y'); rect(g, 8, 12, 8, 14, 'y')
    disc(g, 2.5, 3.5, 1.5, 'y')
    g = outline(g)
    for x, y in ((6, 7), (7, 8), (5, 9)):
        put(g, x, y, 'L')
    return g

def envelope():
    g = blank()
    rect(g, 1, 4, 14, 12, 'w')
    line(g, 1, 4, 7, 9, 'W'); line(g, 14, 4, 8, 9, 'W')
    disc(g, 7.5, 9, 1.3, 'r')
    return outline(g)

def bow():
    g = blank()
    for y in range(1, 15):
        x = 4 + int(4 * math.sin(math.pi * (y - 1) / 13))
        put(g, x, y, 'b'); put(g, x + 1, y, 'B')
    line(g, 4, 1, 4, 14, 'w')
    line(g, 3, 8, 14, 8, 'b'); put(g, 14, 7, 's'); put(g, 14, 9, 's'); put(g, 15, 8, 's')
    put(g, 2, 7, 'r'); put(g, 2, 9, 'r')
    return outline(g)

def ogre():
    g = blank()
    disc(g, 7.5, 8.5, 6.2, 'n')
    rect(g, 4, 6, 6, 7, 'w'); rect(g, 9, 6, 11, 7, 'w'); put(g, 5, 7, 'd'); put(g, 10, 7, 'd')
    rect(g, 4, 11, 11, 12, 'R'); put(g, 5, 10, 'w'); put(g, 10, 10, 'w')
    put(g, 1, 4, 'n'); put(g, 14, 4, 'n'); put(g, 1, 3, 'n'); put(g, 14, 3, 'n')
    return outline(g)

def island():
    g = blank()
    rect(g, 0, 12, 15, 15, 'l'); put(g, 2, 13, 'm'); put(g, 12, 14, 'm')
    for y in range(10, 13):
        rect(g, 3 + (12 - y), y, 12 - (12 - y), y, 't')
    line(g, 8, 10, 9, 4, 'b')
    for x, y in ((5, 3), (6, 2), (7, 2), (8, 3), (10, 2), (11, 3), (12, 4), (9, 3), (7, 4), (11, 2), (6, 4)):
        put(g, x, y, 'N')
    disc(g, 2.5, 2.5, 1.6, 'y')
    return outline(g)

def stoneface():
    g = blank()
    rect(g, 2, 1, 13, 15, 'g')
    rect(g, 2, 1, 13, 2, 'G')
    rect(g, 4, 5, 6, 6, 'd'); rect(g, 9, 5, 11, 6, 'd'); put(g, 5, 5, 'y'); put(g, 10, 5, 'y')
    rect(g, 7, 7, 8, 10, 'G'); rect(g, 5, 12, 10, 12, 'd')
    for x, y in ((3, 9), (12, 11), (11, 3)):
        put(g, x, y, 'G')
    return outline(g)

def forest():
    g = blank()
    for cx, top in ((3, 2), (8, 0), (13, 3)):
        for y in range(top, 13):
            half = (y - top) // 2
            rect(g, cx - half, y, cx + half, y, 'N')
        rect(g, cx, 13, cx, 15, 'B')
    g = outline(g)
    for x, y in ((7, 8), (9, 8), (2, 10), (4, 10), (12, 11), (14, 11)):
        put(g, x, y, 'y')
    return g

def mountains():
    g = blank()
    rect(g, 0, 11, 15, 15, 'n')
    for cx, h in ((4, 8), (11, 9)):
        for y in range(11 - h, 12):
            half = y - (11 - h)
            rect(g, cx - half, y, cx + half, y, 'g' if y > 11 - h + 2 else 'w')
    disc(g, 13.5, 1.5, 1.4, 'y')
    rect(g, 7, 12, 8, 15, 'l')
    return outline(g)

def totem():
    g = blank()
    rect(g, 4, 1, 11, 13, 'p'); rect(g, 3, 14, 12, 15, 'G')
    rect(g, 5, 3, 6, 4, 'y'); rect(g, 9, 3, 10, 4, 'y'); rect(g, 6, 8, 9, 9, 'P')
    for x in range(4, 12, 2):
        put(g, x, 11, 'P')
    return outline(g)

def coach():
    g = blank()
    rect(g, 3, 3, 12, 10, 'y'); rect(g, 4, 1, 11, 2, 'Y')
    rect(g, 5, 4, 7, 7, 'm'); rect(g, 9, 4, 10, 9, 'Y')
    disc(g, 4.5, 12, 2.3, 'G'); disc(g, 11.5, 12, 2.3, 'G'); put(g, 4, 12, 'y'); put(g, 11, 12, 'y')
    return outline(g)

def lute():
    g = blank()
    for y in range(7, 15):
        for x in range(1, 11):
            if ((x - 5.5) / 4.6) ** 2 + ((y - 10.5) / 3.8) ** 2 <= 1:
                g[y][x] = 'b'
    disc(g, 5.5, 10.5, 1.2, 'B')
    line(g, 8, 8, 14, 1, 'B'); line(g, 9, 8, 15, 2, 'T')
    rect(g, 13, 0, 15, 1, 'B')
    return outline(g)

def witch():
    g = blank()
    for y in range(1, 11):
        half = (y - 1) // 2
        rect(g, 9 - half, y, 9 + half, y, 'd')
    rect(g, 1, 11, 15, 12, 'd'); rect(g, 6, 10, 12, 10, 'p'); rect(g, 8, 9, 10, 9, 'p')
    for x, y in ((3, 14), (7, 15), (12, 14), (5, 13)):
        put(g, x, y, 'n')
    return outline(g)

def bottle():
    g = blank()
    rect(g, 3, 6, 7, 14, 'R'); rect(g, 4, 2, 6, 5, 'R'); rect(g, 4, 1, 6, 1, 'b')
    rect(g, 3, 9, 7, 11, 't'); put(g, 4, 7, 'r')
    for y in range(7, 11):
        rect(g, 10, y, 13, y, 'w')
    rect(g, 10, 8, 13, 10, 'r'); rect(g, 11, 11, 12, 13, 'w'); rect(g, 10, 14, 13, 14, 'w')
    return outline(g)

def butler():
    def bowtie(g):
        put(g, 6, 9, 'r'); put(g, 9, 9, 'r'); put(g, 7, 9, 'R'); put(g, 8, 9, 'R')
        rect(g, 7, 10, 8, 15, 'w')
    return person('d', extra=bowtie)

def shovel():
    g = blank()
    line(g, 3, 2, 10, 9, 'b'); rect(g, 2, 1, 4, 1, 'B')
    for y in range(9, 15):
        rect(g, 9 + (y - 9) // 3, y, 13 - (y - 9) // 3, y, 's')
    disc(g, 4, 12.5, 1.6, 'y')
    return outline(g)

def plumed():
    g = blank()
    disc(g, 7.5, 9, 5.5, 'y')
    rect(g, 4, 9, 11, 10, 'd'); rect(g, 7, 9, 8, 14, 'Y')
    for x in range(5, 11):
        put(g, x, 3 - (1 if 6 < x < 10 else 0), 'w')
    rect(g, 6, 1, 9, 2, 'w')
    for y in range(9, 15):
        for x in range(16):
            if (x - 7.5) ** 2 + (y - 9) ** 2 > 30:
                g[y][x] = '.'
    return outline(g)

def star_medal():
    g = blank()
    line(g, 5, 0, 7, 5, 'r'); line(g, 10, 0, 8, 5, 'l')
    pts = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        r = 5.5 if k % 2 == 0 else 2.4
        pts.append((7.5 + r * math.cos(a), 10 - r * math.sin(a)))
    for y in range(16):
        for x in range(16):
            # point in polygon
            inside = False
            for i in range(10):
                x1, y1 = pts[i]; x2, y2 = pts[(i + 1) % 10]
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    inside = not inside
            if inside:
                g[y][x] = 'y'
    put(g, 7, 9, 'w')
    return outline(g)

def spear():
    g = blank()
    line(g, 12, 1, 4, 14, 'b')
    for x, y in ((12, 0), (13, 1), (11, 1), (12, 2), (13, 0))[:4]:
        put(g, x, y, 's')
    disc(g, 4.5, 8.5, 3.2, 'R'); disc(g, 4.5, 8.5, 1.2, 'y')
    return outline(g)

def owl():
    g = blank()
    for y in range(3, 15):
        for x in range(2, 14):
            if ((x - 7.5) / 5.5) ** 2 + ((y - 9) / 6) ** 2 <= 1:
                g[y][x] = 'b'
    disc(g, 5.5, 7, 2, 'w'); disc(g, 9.5, 7, 2, 'w'); put(g, 5, 7, 'd'); put(g, 10, 7, 'd')
    put(g, 7, 9, 'y'); put(g, 8, 9, 'y'); put(g, 3, 2, 'b'); put(g, 12, 2, 'b')
    for x, y in ((5, 11), (7, 12), (9, 11), (6, 13), (8, 13)):
        put(g, x, y, 'T')
    rect(g, 5, 15, 6, 15, 'y'); rect(g, 9, 15, 10, 15, 'y')
    return outline(g)

def wrecking():
    g = blank()
    line(g, 2, 0, 8, 6, 'G')
    disc(g, 9.5, 8.5, 3.0, 'd'); put(g, 8, 7, 'G')
    for y in range(11, 16):
        for x in range(0, 16):
            if (x + (y % 2) * 2) % 4 != 3 and not (x > 9 and y < 13):
                g[y][x] = 'r'
    put(g, 12, 10, 'r'); put(g, 14, 9, 'R')
    return outline(g)

def cell():
    g = blank()
    rect(g, 1, 1, 14, 14, 'g'); rect(g, 3, 3, 12, 12, 'd')
    for x in (4, 6, 8, 10):
        rect(g, x, 3, x, 12, 'G')
    for x, y in ((1, 5), (13, 9), (2, 12)):
        put(g, x, y, 'G')
    return outline(g)

def campfire():
    g = blank()
    line(g, 2, 14, 13, 11, 'b'); line(g, 2, 11, 13, 14, 'B')
    for y in range(3, 12):
        half = max(0, 4 - abs(y - 9)) if y > 6 else (y - 3) // 2
        rect(g, 8 - half, y, 7 + half, y, 'o')
    for y in range(6, 11):
        half = max(0, 2 - abs(y - 9)) if y > 7 else 0
        rect(g, 8 - half, y, 7 + half, y, 'y')
    put(g, 7, 2, 'r'); put(g, 8, 4, 'r')
    return outline(g)

def hourglass():
    g = blank()
    rect(g, 3, 1, 12, 2, 'b'); rect(g, 3, 13, 12, 14, 'b')
    for y in range(3, 13):
        half = 4 - (y - 3) if y < 8 else (y - 8)
        rect(g, 8 - max(half, 0) - 1, y, 7 + max(half, 0) + 1, y, 'm')
    for y in range(9, 13):
        half = (y - 8)
        rect(g, 8 - half, y, 7 + half, y, 't')
    put(g, 7, 7, 't'); put(g, 8, 8, 't')
    return outline(g)

def mapscroll():
    g = blank()
    rect(g, 1, 2, 14, 13, 't')
    for x in range(1, 15, 3):
        rect(g, x, 2, x, 13, 'T')
    for x, y in ((3, 11), (4, 10), (6, 10), (7, 9), (8, 7), (10, 6), (11, 5)):
        put(g, x, y, 'r')
    put(g, 12, 3, 'R'); put(g, 11, 4, 'R'); put(g, 13, 4, 'R'); put(g, 12, 5, 'R')
    return outline(g)

def mask():
    g = blank()
    for y in range(4, 11):
        for x in range(1, 15):
            if ((x - 7.5) / 7) ** 2 + ((y - 7) / 3.6) ** 2 <= 1:
                g[y][x] = 'p'
    disc(g, 4.5, 7, 1.6, '.'); disc(g, 10.5, 7, 1.6, '.')
    rect(g, 7, 9, 8, 10, 'P')
    for x, y in ((2, 3), (1, 2), (13, 3), (14, 2), (7, 3)):
        put(g, x, y, 'y')
    line(g, 12, 10, 14, 15, 'b')
    return outline(g)

def scales():
    g = blank()
    rect(g, 7, 2, 8, 13, 'Y'); rect(g, 4, 14, 11, 15, 'Y'); rect(g, 1, 3, 14, 3, 'Y')
    for cx in (3, 12):
        line(g, cx, 3, cx - 2, 8, 'G'); line(g, cx, 3, cx + 2, 8, 'G')
        rect(g, cx - 3, 9, cx + 3, 9, 'y'); rect(g, cx - 2, 10, cx + 2, 10, 'Y')
    disc(g, 3, 7.5, 1, 's'); disc(g, 12, 7.5, 1, 'y')
    return outline(g)

def target():
    g = blank()
    for r, c in ((7, 'r'), (5.5, 'w'), (4, 'r'), (2.5, 'w'), (1.2, 'r')):
        disc(g, 7.5, 7.5, r, c)
    line(g, 15, 0, 8, 7, 'b'); put(g, 15, 1, 'n'); put(g, 14, 0, 'n')
    return outline(g)

def footprints():
    g = blank()
    for (x, y) in ((3, 11), (7, 7), (11, 3)):
        rect(g, x, y, x + 1, y + 3, 'b'); put(g, x, y - 1, 'b'); put(g, x + 1, y - 1, 'b')
    for (x, y) in ((5, 13), (9, 9), (13, 5)):
        rect(g, x, y, x + 1, y + 2, 'B')
    return outline(g)

def spyglass():
    g = blank()
    for t in range(0, 11):
        x, y = 2 + t, 12 - t
        rect(g, x, y, x + 1, y + 1, 'Y' if t < 4 else ('y' if t < 8 else 'b'))
    disc(g, 13, 2.5, 1.6, 'm')
    rect(g, 3, 14, 12, 15, 'G')
    return outline(g)

def blueprint():
    g = blank()
    rect(g, 1, 1, 14, 14, 'L')
    for i in range(2, 14, 3):
        rect(g, 1, i, 14, i, 'l'); rect(g, i, 1, i, 14, 'l')
    line(g, 4, 8, 8, 4, 'w'); line(g, 8, 4, 12, 8, 'w'); rect(g, 5, 8, 11, 8, 'w')
    rect(g, 5, 8, 5, 12, 'w'); rect(g, 11, 8, 11, 12, 'w'); rect(g, 5, 12, 11, 12, 'w')
    return outline(g)

ART['Lucky Coin'] = coin('n', 'N', 'w', 1)
ART['Squire'] = person('l', 'g', 'G')
ART['Farmhand'] = person('b', 'y', 'Y')
ART['Rat Catcher'] = rat()
ART['Demolish'] = wrecking()
ART['Charm Stone'] = gem()
ART['Escort'] = shield()
ART['Oubliette'] = cell()
ART['Satchel'] = bag()
ART['Trail Guide'] = compass()
ART['Mimic'] = mirror()
ART['Jackdaw'] = bird()
ART['Courier'] = envelope()
ART['Skinflint'] = recolor(ART['Pawnbroker'], {'b': 'N', 'B': 'k', 'y': 'c'})
ART['Harbor Town'] = ship()
ART['Woodsman'] = bow()
ART['Transmute'] = recolor(ART['Quack'], {'n': 'p', 'N': 'P'})
ART['Tinkerer'] = recolor(ART['Master Craftsman'], {'y': 's', 'Y': 'g'})
ART['Toll Ogre'] = ogre()
ART['Far Shores'] = island()
ART['Colossus'] = stoneface()
ART['Eerie Forest'] = forest()
ART['Hidden Valley'] = mountains()
ART['Cursed Idol'] = totem()
ART['Gilded Coach'] = coach()
ART['Bard'] = lute()
ART['Bog Witch'] = witch()
ART['Buried Cache'] = recolor(chest(True), {'b': 'B'})
for x in range(16):
    for y in (13, 14, 15):
        if ART['Buried Cache'][y][x] in '.kB':
            ART['Buried Cache'][y][x] = 't'
ART['Vintner'] = bottle()
ART['Retainer'] = butler()
ART['Scavenger'] = shovel()
ART['Swordsman'] = sword()
ART['Paladin'] = plumed()
ART['Legend'] = star_medal()
ART['Recruit'] = spear()
ART['Outlaw'] = person('G', 'G', 'G', extra=lambda g: rect(g, 5, 6, 10, 7, 'd'))
ART['Acolyte'] = recolor(study(), {'L': 'P', 'w': 'w'})
ART['Sage'] = owl()
# Events
ART['Charity'] = recolor(ART['Almoner'], {'b': 'T', 'B': 'b'})
ART['IOU'] = recolor(tax(), {'r': 'l', 'R': 'L'})
ART['Errand'] = compass('s')
ART['Stash'] = recolor(chest(False, coins=False), {'b': 'B'})
ART['Scout Ahead'] = spyglass()
ART['Market Day'] = recolor(tradefair(), {'r': 'n'})
ART['Pyre'] = campfire()
ART['Long Voyage'] = ship('t', 'B', 'l')
ART['Toll Road'] = recolor(ART['Waystation'], {'t': 'y', 'T': 'Y'})
ART['Blueprint'] = blueprint()
ART['Second Wind'] = hourglass()
ART['Grand Tour'] = mapscroll()
ART['Gala'] = mask()
ART['Ransack'] = recolor(raiders(), {'s': 'y', 'g': 'Y'})
ART['Sea Lane'] = ship('m', 'b', 'y')
ART['Barter'] = scales()
ART['Old Lore'] = recolor(study(), {'L': 'B', 'w': 't', 'W': 'T'})
ART['Drill'] = target()
ART['Bequest'] = recolor(tax(), {'r': 'y', 'R': 'Y'})
ART['Trailblazing'] = footprints()


# ======================= Tidewater =======================
def waves(g, y=14, c='l', hi='m'):
    rect(g, 0, y, 15, 15, c)
    for x in range(0, 16, 4):
        put(g, x + 1, y, hi); put(g, x + 2, y, hi)

def s_holdchest():
    g = blank()
    rect(g, 2, 6, 13, 13, 'B'); rect(g, 2, 6, 13, 7, 'C')
    rect(g, 2, 10, 13, 10, 'G'); rect(g, 4, 6, 4, 13, 'G'); rect(g, 11, 6, 11, 13, 'G')
    rect(g, 7, 2, 8, 2, 'g'); put(g, 6, 3, 'g'); put(g, 9, 3, 'g'); put(g, 6, 4, 'g'); put(g, 9, 4, 'g')
    rect(g, 6, 5, 9, 8, 'y'); put(g, 7, 6, 'k'); put(g, 7, 7, 'k')
    return outline(g)

def s_signalfire():
    g = blank()
    waves(g)
    for y in range(6, 14):
        half = 1 + (y - 6) // 3
        rect(g, 8 - half, y, 7 + half, y, 'w')
    rect(g, 5, 8, 10, 8, 'r'); rect(g, 5, 11, 10, 11, 'r')
    rect(g, 6, 5, 9, 5, 'd'); rect(g, 6, 4, 9, 4, 'y'); disc(g, 7.5, 2.5, 1.3, 'o'); put(g, 7, 1, 'y')
    line(g, 10, 3, 14, 1, 'y'); line(g, 5, 3, 1, 1, 'y')
    return outline(g)

def s_reefhamlet():
    g = blank()
    waves(g, 13)
    rect(g, 4, 11, 11, 12, 'T'); rect(g, 4, 12, 4, 13, 'B'); rect(g, 11, 12, 11, 13, 'B')
    rect(g, 5, 7, 10, 10, 'b'); rect(g, 7, 8, 8, 10, 'B')
    for y in range(3, 7):
        half = 1 + (y - 3)
        rect(g, 8 - half - 1, y, 7 + half + 1, y, 'y')
    rect(g, 12, 6, 12, 11, 'C'); disc(g, 12.5, 5, 1.6, 'N')
    return outline(g)

def s_fishingcove():
    g = blank()
    waves(g, 12); rect(g, 0, 12, 15, 15, 'l')
    for x, y in ((2, 13), (7, 14), (12, 13)):
        put(g, x, y, 'm')
    for y in range(4, 9):
        w = 3 - abs(y - 6)
        rect(g, 7 - w * 2, y, 7 + w, y, 'g')
    put(g, 8, 6, 'd'); rect(g, 2, 4, 3, 8, 'g'); put(g, 1, 4, 'g'); put(g, 1, 8, 'g')
    line(g, 12, 0, 12, 5, 'W'); put(g, 11, 6, 'W'); put(g, 11, 5, 'W')
    return outline(g)

def s_watchpost():
    g = blank()
    rect(g, 7, 6, 8, 15, 'B')
    rect(g, 3, 4, 12, 7, 'b'); rect(g, 3, 4, 12, 4, 'C'); rect(g, 4, 5, 4, 7, 'C'); rect(g, 11, 5, 11, 7, 'C')
    disc(g, 7.5, 2.4, 1.6, 't'); rect(g, 9, 2, 12, 2, 'y')
    rect(g, 7, 0, 8, 0, 'r')
    line(g, 7, 8, 2, 15, 'W'); line(g, 8, 8, 13, 15, 'W')
    return outline(g)

def s_parrot():
    g = blank()
    disc(g, 7, 7, 3.4, 'r'); disc(g, 8.5, 4, 2.4, 'r')
    rect(g, 10, 4, 11, 5, 'y'); put(g, 11, 6, 'y'); put(g, 8, 3, 'w'); put(g, 8, 4, 'd')
    for y in range(6, 11):
        rect(g, 4, y, 5, y, 'n')
    rect(g, 5, 10, 7, 14, 'l'); rect(g, 6, 14, 8, 15, 'L')
    rect(g, 1, 11, 13, 11, 'B'); put(g, 8, 10, 'y'); put(g, 9, 10, 'y')
    return outline(g)

def s_barrel():
    g = blank()
    for y in range(2, 15):
        half = 5 if 4 <= y <= 12 else 4
        rect(g, 8 - half, y, 7 + half, y, 'b')
    for y in (3, 8, 13):
        rect(g, 3, y, 12, y, 'G')
    for x in (5, 8, 11):
        rect(g, x, 2, x, 14, 'B')
    disc(g, 7.5, 1.5, 1.2, 'k'); put(g, 7, 0, 'y')
    return outline(g)

def s_dockshed():
    g = blank()
    for y in range(1, 6):
        half = 2 + y
        rect(g, 8 - half, y, 7 + half, y, 'R')
    rect(g, 2, 6, 13, 14, 'T'); rect(g, 2, 6, 13, 6, 'B')
    rect(g, 6, 9, 9, 14, 'B')
    rect(g, 10, 11, 14, 15, 'b'); line(g, 10, 11, 14, 15, 'B'); line(g, 14, 11, 10, 15, 'B')
    rect(g, 0, 15, 15, 15, 'G')
    return outline(g)

def s_chain():
    g = blank()
    for i, (cx, cy) in enumerate(((3, 3), (6, 6), (9, 9), (12, 12))):
        c = 'g' if i % 2 == 0 else 'G'
        disc(g, cx, cy, 2.6, c); disc(g, cx, cy, 1.1, '.')
    rect(g, 11, 1, 14, 1, 'r'); rect(g, 13, 0, 13, 4, 'r')
    return outline(g)

def s_barge():
    g = blank()
    waves(g)
    rect(g, 1, 11, 14, 13, 'B'); rect(g, 1, 11, 14, 11, 'b')
    rect(g, 2, 7, 5, 10, 'T'); rect(g, 6, 8, 9, 10, 'T'); rect(g, 10, 6, 13, 10, 'T')
    for (x0, y0) in ((2, 7), (6, 8), (10, 6)):
        rect(g, x0, y0, x0 + 3, y0, 'C'); rect(g, x0 + 1, y0, x0 + 1, 10, 'C')
    line(g, 14, 10, 15, 3, 'B')
    return outline(g)

def s_pickpocket():
    g = bag('P', 'p')
    for x, y in ((11, 2), (12, 3), (13, 2)):
        put(g, x, y, 'y')
    disc(g, 12.5, 2.5, 1.2, 'y'); put(g, 12, 2, 'Y')
    return g

def s_atoll():
    g = blank()
    rect(g, 0, 0, 15, 15, 'l')
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 8)
            if 4.2 <= d <= 6.2:
                g[y][x] = 't'
            elif d < 4.2:
                g[y][x] = 'm'
    for x, y in ((3, 4), (12, 11), (4, 12)):
        rect(g, x, y - 2, x, y, 'C'); put(g, x - 1, y - 3, 'N'); put(g, x + 1, y - 3, 'N'); put(g, x, y - 3, 'n')
    return g

def s_anchor():
    g = blank()
    disc(g, 7.5, 2, 1.6, 'G'); disc(g, 7.5, 2, 0.6, '.')
    rect(g, 7, 3, 8, 13, 'G'); rect(g, 4, 5, 11, 5, 'G')
    for x in range(2, 14):
        y = 13 - int(round(3 - ((x - 7.5) ** 2) / 10.5))
        put(g, x, y, 'G'); put(g, x, y + 1, 'g')
    put(g, 2, 10, 'G'); put(g, 13, 10, 'G'); put(g, 1, 9, 'G'); put(g, 14, 9, 'G')
    line(g, 11, 1, 15, 5, 'r'); put(g, 15, 6, 'r')
    return outline(g)

def s_rockpools():
    g = blank()
    rect(g, 0, 9, 15, 15, 'L')
    disc(g, 4, 10, 3.5, 'G'); disc(g, 12, 12, 3.2, 'g'); disc(g, 9, 9, 2.5, 'G')
    rect(g, 1, 13, 7, 15, 'l'); put(g, 3, 14, 'm')
    for x, y in ((11, 4), (11, 2), (11, 6), (9, 4), (13, 4), (10, 3), (12, 3), (10, 5), (12, 5)):
        put(g, x, y, 'o')
    put(g, 11, 4, 'y')
    return outline(g)

def s_tornmap():
    g = blank()
    rect(g, 1, 2, 14, 13, 't')
    for y in range(2, 14):
        if y % 3 == 0: put(g, 14, y, '.'); put(g, 13, y, '.')
        if y % 4 == 1: put(g, 1, y, '.')
    rect(g, 1, 2, 14, 2, 'T'); rect(g, 1, 13, 14, 13, 'T')
    for x, y in ((3, 4), (4, 5), (5, 6), (6, 6), (7, 7), (8, 8), (9, 8)):
        put(g, x, y, 'C')
    line(g, 9, 9, 12, 12, 'r'); line(g, 12, 9, 9, 12, 'r')
    line(g, 8, 2, 6, 13, 'T')
    return outline(g)

def s_souk():
    g = blank()
    for i, (c, d) in enumerate((('r', 'R'), ('y', 'Y'), ('n', 'N'))):
        x0 = i * 5
        for y in range(2, 7):
            half = y - 1
            rect(g, x0 + 2 - min(half, 2), y, x0 + 2 + min(half, 2), y, c if (y % 2) else d)
        rect(g, x0 + 0, 7, x0 + 0, 13, 'B'); rect(g, x0 + 4, 7, x0 + 4, 13, 'B')
        rect(g, x0 + 1, 10, x0 + 3, 11, 'T')
    put(g, 2, 9, 'o'); put(g, 7, 9, 'p'); put(g, 12, 9, 'y')
    rect(g, 0, 14, 15, 15, 'T')
    return outline(g)

def s_farstation():
    g = blank()
    for y in range(11, 16):
        half = 3 + (y - 11) * 2
        rect(g, 8 - half, y, 7 + half, y, 'N')
    rect(g, 5, 4, 10, 11, 'g'); rect(g, 5, 4, 10, 4, 'G')
    for x in (5, 7, 9):
        put(g, x, 3, 'g')
    put(g, 10, 3, 'g'); rect(g, 7, 7, 8, 9, 'd')
    rect(g, 11, 0, 11, 4, 'B'); rect(g, 12, 0, 14, 1, 'r')
    return outline(g)

def s_buccaneer():
    g = blank()
    disc(g, 7.5, 8, 4.2, 't')
    rect(g, 2, 3, 13, 5, 'd'); rect(g, 4, 1, 11, 3, 'd'); rect(g, 7, 2, 8, 3, 'w')
    rect(g, 4, 7, 7, 7, 'd'); disc(g, 5.5, 8, 1.1, 'd'); put(g, 10, 8, 'd')
    rect(g, 6, 11, 10, 12, 'C'); rect(g, 6, 11, 10, 11, 'B')
    put(g, 12, 9, 'y'); put(g, 12, 10, 'y')
    return outline(g)

def s_stormwitch():
    g = recolor(witch(), {'p': 'l', 'n': 'm'})
    line(g, 2, 1, 4, 4, 'y'); line(g, 4, 4, 2, 6, 'y'); line(g, 2, 6, 4, 9, 'y')
    return g

def s_strategist():
    g = blank()
    rect(g, 1, 9, 14, 15, 'w')
    for y in range(9, 16):
        for x in range(1, 15):
            if (x // 2 + y // 2) % 2:
                g[y][x] = 'd'
    rect(g, 6, 6, 9, 8, 'b'); rect(g, 5, 7, 10, 8, 'b')
    disc(g, 7.5, 3.5, 2.6, 'b'); rect(g, 9, 2, 11, 3, 'b'); put(g, 6, 2, 'k'); put(g, 7, 1, 'B')
    return outline(g)

def s_quay():
    g = blank()
    waves(g, 12); rect(g, 0, 12, 15, 15, 'l')
    rect(g, 0, 8, 15, 10, 'T'); for_x = [1, 5, 9, 13]
    for x in for_x:
        rect(g, x, 8, x, 10, 'b'); rect(g, x, 11, x, 15, 'B')
    rect(g, 11, 5, 12, 7, 'G'); rect(g, 10, 5, 13, 5, 'G')
    line(g, 12, 6, 15, 3, 'W')
    return outline(g)

ART['Hold Chest'] = s_holdchest()
ART['Signal Fire'] = s_signalfire()
ART['Reef Hamlet'] = s_reefhamlet()
ART['Sextant'] = coin('m', 'L', 'w', 1)
for x, y in ((11, 11), (12, 12), (13, 13), (11, 13), (13, 11)):
    put(ART['Sextant'], x, y, 'y')
ART['Fishing Cove'] = s_fishingcove()
ART['Watch Post'] = s_watchpost()
ART['Parrot'] = s_parrot()
ART['Portolan'] = recolor(mapscroll(), {'t': 'm', 'T': 'l', 'r': 'L', 'R': 'r'})
ART['Bootleggers'] = s_barrel()
ART['Dockshed'] = s_dockshed()
ART['Harbor Chain'] = s_chain()
ART['Supply Barge'] = s_barge()
ART['Pickpocket'] = s_pickpocket()
ART['Atoll'] = s_atoll()
ART['Deckhand'] = person('L', 'w', 'W', extra=lambda g: (rect(g, 5, 10, 10, 10, 'w'), rect(g, 5, 12, 10, 12, 'w')))
ART['Wrecker'] = s_anchor()
ART['Rock Pools'] = s_rockpools()
ART['Torn Map'] = s_tornmap()
ART['Souk'] = s_souk()
ART['Privateer'] = ship('d', 'k', 'w')
ART['Trade Cog'] = ship('y', 'C', 'n', small=True)
ART['Far Station'] = s_farstation()
ART['Buccaneer'] = s_buccaneer()
ART['Storm Witch'] = s_stormwitch()
ART['Strategist'] = s_strategist()
ART['Pay Chest'] = recolor(chest(True), {'b': 'C', 'B': 'R'})
ART['Quay'] = s_quay()


# ================= Iron Crown =================
def fort(wall='g', dark='G', flag='r', towers=2, door='B', extra=None, ground='n'):
    g = blank()
    if ground:
        rect(g, 0, 14, 15, 15, ground)
    rect(g, 3, 7, 12, 13, wall); rect(g, 3, 13, 12, 13, dark)
    for x in range(3, 13, 2):
        put(g, x, 6, wall)
    if towers >= 2:
        rect(g, 0, 4, 3, 13, wall); rect(g, 12, 4, 15, 13, wall)
        for x in (0, 2, 12, 14):
            put(g, x, 3, wall)
    if towers >= 3:
        rect(g, 6, 2, 9, 7, wall); put(g, 6, 1, wall); put(g, 9, 1, wall)
        put(g, 7, 0, flag); put(g, 8, 0, flag)
    elif flag:
        rect(g, 1, 0, 1, 3, 'B'); put(g, 2, 0, flag); put(g, 2, 1, flag)
    rect(g, 7, 10, 8, 13, door)
    put(g, 1, 7, 'd'); put(g, 14, 7, 'd') if towers >= 2 else None
    if extra:
        extra(g)
    return outline(g)

def tent(c='t', d='T'):
    g = blank()
    rect(g, 0, 14, 15, 15, 'n')
    for y in range(2, 14):
        half = (y - 1) // 2 + 1
        rect(g, 8 - half, y, 7 + half, y, c)
        put(g, 8 - half, y, d)
    for y in range(8, 14):
        half = (y - 7) // 2
        rect(g, 8 - half, y, 7 + half, y, 'd')
    rect(g, 7, 0, 8, 1, 'B'); put(g, 9, 0, 'r')
    return outline(g)

def column(c='w', d='W', top='W'):
    g = blank()
    rect(g, 4, 1, 11, 2, top); rect(g, 5, 3, 10, 3, d)
    rect(g, 6, 4, 9, 12, c)
    for x in (7, 9):
        rect(g, x, 4, x, 12, d)
    rect(g, 5, 13, 10, 13, d); rect(g, 3, 14, 12, 15, top)
    return outline(g)

def arch(c='w', d='W', inner=None):
    g = blank()
    rect(g, 1, 3, 14, 15, c); rect(g, 0, 1, 15, 2, d)
    disc(g, 7.5, 9, 3.6, inner or '.')
    rect(g, 4, 9, 11, 15, inner or '.')
    for y in range(3, 16, 3):
        put(g, 1, y, d); put(g, 14, y, d)
    return outline(g)

def crown(c='y', d='Y', gemc='r'):
    g = blank()
    rect(g, 2, 8, 13, 12, c); rect(g, 2, 12, 13, 12, d)
    for x, top in ((2, 3), (5, 5), (7, 2), (10, 5), (13, 3)):
        rect(g, x, top, x + (1 if x == 7 else 0), 8, c)
    put(g, 7, 1, gemc); put(g, 8, 1, gemc)
    for x in (4, 7, 11):
        put(g, x, 10, gemc)
    return outline(g)

def horse(c='b', d='B', mane='d'):
    g = blank()
    rect(g, 3, 7, 11, 10, c)
    rect(g, 10, 3, 12, 8, c); rect(g, 12, 4, 14, 5, c)
    rect(g, 9, 2, 10, 6, mane); put(g, 11, 2, c)
    for x in (3, 5, 9, 11):
        rect(g, x, 11, x, 14, d)
    line(g, 2, 7, 0, 11, mane)
    put(g, 12, 4, 'd')
    return outline(g)

def hexagon(c='r', d='R', mark='w'):
    g = blank()
    for y in range(2, 14):
        half = 7 - max(0, abs(y - 7.5) - 2.5)
        rect(g, round(8 - half), y, round(7 + half), y, c)
    rect(g, 2, 12, 13, 13, d)
    for x, y in ((6, 5), (7, 5), (8, 5), (9, 6), (8, 7), (7, 8), (7, 10)):
        put(g, x, y, mark)
    return outline(g)

def laurel(c='n', d='N', ribbon='r'):
    g = blank()
    for y in range(3, 12):
        dx = int(round(4.5 * math.sin((y - 2) / 10 * math.pi)))
        put(g, 7 - dx - 1, y, c); put(g, 8 + dx + 1, y, c)
        put(g, 7 - dx - 2, y, d) if y % 2 else None
        put(g, 8 + dx + 2, y, d) if y % 2 else None
    rect(g, 6, 12, 9, 13, ribbon); put(g, 5, 14, ribbon); put(g, 10, 14, ribbon)
    return outline(g)

def coinstack(c='y', d='Y', heights=(3, 5, 2)):
    g = blank()
    for k, h in enumerate(heights):
        x0 = 1 + k * 5
        for i in range(h):
            y = 13 - i * 2
            rect(g, x0, y, x0 + 3, y, c); rect(g, x0, y + 1, x0 + 3, y + 1, d)
    return outline(g)

def ic_spire():
    g = blank()
    rect(g, 0, 14, 15, 15, 'n')
    rect(g, 5, 6, 10, 13, 's'); rect(g, 5, 13, 10, 13, 'g')
    for y in range(0, 6):
        half = y // 2
        rect(g, 8 - half - 1, y, 7 + half + 1, y, 'L')
    put(g, 7, 8, 'd'); put(g, 8, 8, 'd'); rect(g, 7, 11, 8, 13, 'B')
    return outline(g)

def ic_rings():
    g = blank()
    for cx in (5.5, 10):
        for y in range(16):
            for x in range(16):
                v = ((x - cx) / 4.6) ** 2 + ((y - 8) / 4.6) ** 2
                if 0.5 <= v <= 1:
                    g[y][x] = 'y'
    put(g, 10, 3, 'm'); put(g, 9, 3, 'w')
    return outline(g)

def house(wall='t', roof='r', door='B', ground='n'):
    g = blank()
    rect(g, 0, 14, 15, 15, ground)
    rect(g, 3, 8, 12, 13, wall)
    for y in range(2, 8):
        half = y - 1
        rect(g, 8 - half, y, 7 + half, y, roof)
    rect(g, 7, 10, 8, 13, door); rect(g, 4, 9, 5, 10, 'm'); rect(g, 10, 9, 11, 10, 'm')
    return outline(g)

def skull():
    g = blank()
    disc(g, 7.5, 6.5, 5, 'w'); rect(g, 5, 10, 10, 13, 'w')
    rect(g, 4, 5, 6, 7, 'd'); rect(g, 9, 5, 11, 7, 'd'); put(g, 7, 9, 'd'); put(g, 8, 9, 'd')
    for x in (5, 7, 9):
        put(g, x, 12, 'W')
    return outline(g)

def ic_trebuchet():
    g = blank()
    rect(g, 2, 12, 13, 13, 'b'); put(g, 3, 14, 'B'); put(g, 12, 14, 'B')
    line(g, 4, 12, 8, 6, 'B'); line(g, 12, 12, 8, 6, 'B')
    line(g, 2, 3, 13, 9, 'b'); rect(g, 12, 9, 14, 11, 'G')
    disc(g, 2, 2, 1.5, 'g')
    return outline(g)

def ic_rubble():
    g = blank()
    for cx, cy, r, c in ((4, 11, 3, 'g'), (10, 11.5, 3.4, 'G'), (7, 7, 2.6, 'g'), (12, 6, 1.6, 'G'), (3, 6, 1.4, 'G')):
        disc(g, cx, cy, r, c)
    put(g, 4, 10, 's'); put(g, 7, 6, 's'); put(g, 10, 10, 'g')
    return outline(g)

def ic_purse():
    g = bag('r', 'R')
    for x, y in ((6, 9), (9, 10), (7, 12)):
        put(g, x, y, 'y')
    return g

def ic_grange():
    g = blank()
    rect(g, 0, 14, 15, 15, 'n')
    rect(g, 2, 10, 13, 13, 'b'); rect(g, 2, 10, 13, 10, 'B')
    for x, c in ((3, 'r'), (5, 'o'), (7, 'n'), (9, 'y'), (11, 'p')):
        disc(g, x + 0.5, 8.5, 1.2, c)
    rect(g, 2, 2, 2, 9, 'B'); rect(g, 13, 2, 13, 9, 'B'); rect(g, 1, 1, 14, 3, 'w'); rect(g, 1, 2, 14, 2, 'r')
    return outline(g)

def ic_sanctum():
    g = blank()
    rect(g, 0, 14, 15, 15, 'W')
    for y in range(2, 6):
        half = (y - 1) * 2
        rect(g, 8 - half, y, 7 + half, y, 'w')
    rect(g, 1, 6, 14, 6, 'W')
    for x in (2, 5, 10, 13):
        rect(g, x, 7, x, 13, 'w')
    rect(g, 7, 9, 8, 13, 'y')
    return outline(g)

def ic_record():
    g = blank()
    for i, c in enumerate(('t', 'T', 'w')):
        rect(g, 2 + i * 4, 3, 4 + i * 4, 14, c); rect(g, 2 + i * 4, 5, 4 + i * 4, 5, 'B'); rect(g, 2 + i * 4, 12, 4 + i * 4, 12, 'B')
    rect(g, 1, 15, 14, 15, 'b')
    return outline(g)

def ic_bond():
    g = blank()
    rect(g, 2, 3, 13, 13, 'w'); rect(g, 2, 3, 13, 4, 'W')
    for y in (6, 8, 10):
        rect(g, 4, y, 11, y, 'g')
    disc(g, 11, 11.5, 2.2, 'r'); put(g, 11, 11, 'R')
    return outline(g)

def ic_trinket():
    g = blank()
    line(g, 3, 1, 7, 7, 'y'); line(g, 12, 1, 8, 7, 'y')
    disc(g, 7.5, 10.5, 3.5, 'n'); disc(g, 7.5, 10.5, 1.6, 'N'); put(g, 6, 9, 'w')
    return outline(g)

def ic_agora():
    g = blank()
    rect(g, 0, 13, 15, 15, 'W')
    for x in (1, 5, 10, 14):
        rect(g, x, 4, x, 12, 'w')
    rect(g, 0, 2, 15, 3, 'W')
    for x, c in ((3, 'r'), (7, 'l'), (12, 'n')):
        disc(g, x + 0.5, 9, 1.6, 't'); rect(g, x - 1, 11, x + 2, 12, c)
    return outline(g)

def ic_gardener():
    def ex(g):
        rect(g, 12, 3, 12, 14, 'B'); rect(g, 10, 13, 14, 14, 'g')
    return person('n', 'y', 'Y', extra=ex)

def ic_centurion():
    def ex(g):
        rect(g, 4, 1, 11, 3, 'y'); rect(g, 6, 0, 9, 0, 'r')
        rect(g, 1, 9, 3, 15, 'r'); rect(g, 1, 11, 3, 11, 'y')
    return person('R', extra=ex)

def ic_hunt():
    g = forest()
    disc(g, 8, 11, 2.5, 'b'); rect(g, 6, 8, 6, 9, 'B'); rect(g, 10, 8, 10, 9, 'B'); put(g, 9, 11, 'd')
    return g

def ic_architect():
    g = blueprint()
    line(g, 3, 13, 9, 3, 'y'); line(g, 9, 3, 13, 13, 'y')
    return g

def ic_quarter():
    g = blank()
    rect(g, 0, 15, 15, 15, 'g')
    for x0, x1, top, c in ((0, 4, 5, 't'), (5, 10, 2, 'T'), (11, 15, 7, 'c')):
        rect(g, x0, top, x1, 14, c)
        for wy in range(top + 2, 13, 3):
            for wx in range(x0 + 1, x1, 2):
                put(g, wx, wy, 'y')
    return outline(g)

def ic_smith():
    g = blank()
    rect(g, 2, 9, 13, 10, 'G'); rect(g, 4, 11, 11, 11, 'G'); rect(g, 6, 12, 9, 14, 'G'); rect(g, 4, 15, 11, 15, 'G')
    rect(g, 1, 9, 2, 9, 'G')
    rect(g, 9, 2, 13, 4, 'g'); rect(g, 10, 5, 10, 8, 'b')
    put(g, 6, 7, 'o'); put(g, 4, 6, 'y'); put(g, 7, 5, 'y')
    g = outline(g)
    for x, y in ((8, 1), (12, 0)):
        put(g, x, y, 'y')
    return g

def ic_spellweaver():
    g = recolor(witch(), {'d': 'P', 'p': 'y'})
    for x, y in ((2, 3), (13, 6), (4, 8), (12, 1)):
        put(g, x, y, 'y')
    return g

def ic_offering():
    g = blank()
    rect(g, 3, 9, 12, 14, 'W'); rect(g, 2, 8, 13, 8, 'w')
    for y in range(2, 8):
        half = max(0, 3 - abs(y - 5))
        rect(g, 8 - half, y, 7 + half, y, 'o')
    rect(g, 7, 4, 8, 7, 'y')
    return outline(g)

def ic_circlet():
    g = blank()
    for y in range(4, 12):
        for x in range(1, 15):
            v = ((x - 7.5) / 6.5) ** 2 + ((y - 8) / 3.5) ** 2
            if 0.55 <= v <= 1:
                g[y][x] = 'y'
    put(g, 7, 4, 'l'); put(g, 8, 4, 'l'); put(g, 2, 8, 'r'); put(g, 13, 8, 'r')
    return outline(g)

def ic_magistrate():
    def ex(g):
        rect(g, 4, 9, 11, 15, 'w'); rect(g, 7, 9, 8, 15, 'r')
        rect(g, 3, 1, 12, 2, 'w')
    return person('w', extra=ex)

def ic_trading():
    g = house('w', 'L', 'B')
    rect(g, 2, 7, 13, 8, 'r')
    for x in range(2, 14, 2):
        put(g, x, 8, 'w')
    return g

def ic_homesteaders():
    g = blank()
    rect(g, 0, 12, 15, 15, 'C')
    for x in range(1, 15, 3):
        rect(g, x, 13, x + 1, 13, 'B')
    rect(g, 5, 2, 5, 11, 'B'); rect(g, 3, 2, 7, 3, 's')
    rect(g, 10, 7, 13, 11, 'b'); rect(g, 9, 6, 14, 6, 'r')
    return outline(g)

def ic_pitfighter():
    def ex(g):
        rect(g, 12, 2, 12, 12, 's'); rect(g, 11, 10, 13, 10, 'y')
        disc(g, 3, 12, 2.6, 'C'); put(g, 3, 12, 'y')
    return person('C', extra=ex)

def ic_horserace():
    g = horse('b', 'B', 'd')
    rect(g, 6, 5, 8, 6, 'r'); put(g, 7, 4, 't')
    return g

def ic_country():
    g = house('w', 'o', 'B')
    disc(g, 1.5, 9, 1.6, 'N'); disc(g, 14, 9, 1.6, 'N')
    return g

ART['Bivouac'] = tent()
ART['Booty'] = recolor(chest(True), {'b': 'R', 'B': 'k'})
ART['Magistrate'] = ic_magistrate()
ART['Trading House'] = ic_trading()
ART['Homesteaders'] = ic_homesteaders()
ART['Thriving Town'] = recolor(ic_quarter(), {'t': 'w', 'T': 'o', 'c': 'l'})
ART['Trebuchet'] = ic_trebuchet()
ART['Rubble'] = ic_rubble()
ART['Pit Fighter'] = ic_pitfighter()
ART['Prize Purse'] = ic_purse()
ART['Modest Fort'] = fort('T', 'C', None, towers=0)
ART['Ruined Fort'] = fort('g', 'G', None, towers=2, extra=lambda g: (rect(g, 12, 0, 15, 5, '.'), rect(g, 4, 6, 6, 8, '.'), put(g, 10, 12, 'n')))
ART['Little Fort'] = fort('s', 'g', 'r', towers=2)
ART['Ghostly Fort'] = fort('P', 'd', 'w', towers=2, door='d', ground='d', extra=lambda g: (put(g, 5, 9, 'm'), put(g, 10, 9, 'm')))
ART['Lavish Fort'] = fort('y', 'Y', 'p', towers=2, door='R')
ART['Vast Fort'] = fort('t', 'T', 'l', towers=3)
ART['Great Fort'] = fort('w', 'W', 'r', towers=3, door='y')
ART['Royal Fort'] = fort('p', 'P', 'y', towers=3, door='y', extra=lambda g: (put(g, 6, 0, 'y'), put(g, 9, 0, 'y')))
ART['Horse Race'] = ic_horserace()
ART['Spellweaver'] = ic_spellweaver()
ART['Grange'] = ic_grange()
ART['Offering'] = ic_offering()
ART['Sanctum'] = ic_sanctum()
ART['Country House'] = ic_country()
ART['Record Room'] = ic_record()
ART['Bond'] = ic_bond()
ART['Trinket'] = ic_trinket()
ART['Circlet'] = ic_circlet()
ART['Agora'] = ic_agora()
ART['Gardener'] = ic_gardener()
ART['Centurion'] = ic_centurion()
ART['Great Hunt'] = ic_hunt()
ART['Architect'] = ic_architect()
ART['Old Quarter'] = ic_quarter()
ART['Sovereign'] = crown('y', 'Y', 'p')
ART['Crown Smith'] = ic_smith()
# Events
ART['Victory Parade'] = laurel()
ART['Reclaim'] = recolor(mapscroll(), {'t': 'n', 'T': 'N'})
ART['Endow'] = recolor(chest(True), {'b': 'w', 'B': 'W'})
ART['Promote'] = star_medal()
ART['Dig'] = shovel()
ART['Levy'] = hexagon()
ART['Revel'] = recolor(bottle(), {'R': 'p'})
ART['Rite'] = recolor(campfire(), {'o': 'p', 'y': 'm'})
ART['Scorched Fields'] = recolor(campfire(), {'b': 'n', 'B': 'N'})
ART['Betrothal'] = ic_rings()
ART['Bonanza'] = coinstack('y', 'Y', (4, 6, 5))
ART['War March'] = recolor(spear(), {'s': 'G'})
ART['Subjugate'] = crown('G', 'd', 'r')
# Landmarks
ART['Waterworks'] = arch('t', 'T', 'l')
ART['Amphitheater'] = arch('W', 'g', 'c')
ART['Brigand Camp'] = recolor(tent('d', 'k'), {'n': 'N'})
ART['Chantry'] = recolor(ic_sanctum(), {'y': 'l', 'W': 'T'})
def ic_springs():
    g = blank()
    for y in range(9, 15):
        for x in range(1, 15):
            if ((x - 7.5) / 7) ** 2 + ((y - 11.5) / 3.2) ** 2 <= 1:
                g[y][x] = 'm' if y < 11 else 'l'
    for x in (4, 8, 12):
        for y in range(2, 8, 2):
            put(g, x + (y // 2) % 2, y, 'w')
    return outline(g)
ART['Hot Springs'] = ic_springs()
ART['Old Battleground'] = recolor(sword(), {'y': 'G', 'b': 'R'})
ART['Arcade'] = arch('w', 'W', None)
ART['Desecrated Altar'] = recolor(ic_offering(), {'o': 'p', 'y': 'P', 'W': 'G', 'w': 'g'})
ART['Penny Well'] = recolor(ic_springs(), {'m': 'c', 'l': 'C'})
ART['Treasure Hall'] = recolor(coinstack('y', 'Y', (2, 4, 3)), {'y': 's', 'Y': 'G'})
ART['Maze'] = target()
ART['High Pass'] = mountains()
ART['Gallery'] = mirror()
ART['Monolith'] = column('G', 'd', 'g')
ART['Grove'] = recolor(forest(), {'y': 'r'})
ART['Throne Hall'] = column('y', 'Y', 'Y')
ART['Barrow'] = skull()
ART['Spire'] = ic_spire()
ART['Victory Gate'] = arch('y', 'Y', None)
ART['Rampart'] = fort('g', 'G', None, towers=0, door='g')
ART['Lair'] = recolor(ogre(), {'n': 'g', 'N': 'G', 'g': 'd'})


def to_image(g):
    im = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(g):
        for x, ch in enumerate(row):
            if ch != '.':
                im.putpixel((x, y), PAL[ch] + (255,))
    return im

def slug(name):
    return name.replace(' ', '-')

if __name__ == '__main__':
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'art')
    os.makedirs(root, exist_ok=True)
    for name, g in ART.items():
        to_image(g).save(os.path.join(root, slug(name) + '.png'))
    print(f'wrote {len(ART)} images to {os.path.normpath(root)}')
    if len(sys.argv) > 1:  # contact sheet for review
        names = list(ART)
        cols, S = 7, 8
        sheet = Image.new('RGBA', (cols * (16 * S + 8), ((len(names) + cols - 1) // cols) * (16 * S + 8)), (230, 220, 200, 255))
        for i, n in enumerate(names):
            im = to_image(ART[n]).resize((16 * S, 16 * S), Image.NEAREST)
            sheet.paste(im, ((i % cols) * (16 * S + 8) + 4, (i // cols) * (16 * S + 8) + 4), im)
        sheet.save(sys.argv[1])
