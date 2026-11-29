# サイコロの絵をプログラムで描く（AI生成だと目の数・並びが崩れるため）
# 使い方: <ComfyUI venv python> tools/dice_art.py
# 出力: assets/img/c_double.webp c_triple.webp c_high.webp c_slow.webp c_pick.webp title_dice.webp
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'assets' / 'raw'
OUT = ROOT / 'assets' / 'img'
SS = 4  # 4倍で描いて縮小（なめらかに）

INK = (74, 52, 38, 255)
PIP = (60, 42, 34, 255)
RED = (214, 52, 52, 255)
FACES = {'top': (255, 252, 244, 255), 'left': (240, 230, 214, 255), 'right': (226, 212, 192, 255)}
# 各面の目の位置（単位正方形）
PIPS = {
    1: [(.5, .5)],
    2: [(.27, .27), (.73, .73)],
    3: [(.25, .25), (.5, .5), (.75, .75)],
    4: [(.27, .27), (.73, .27), (.27, .73), (.73, .73)],
    5: [(.25, .25), (.75, .25), (.5, .5), (.25, .75), (.75, .75)],
    6: [(.27, .23), (.27, .5), (.27, .77), (.73, .23), (.73, .5), (.73, .77)],
}
OPP = {1: 6, 6: 1, 2: 5, 5: 2, 3: 4, 4: 3}


def die(size, top, left, right, rot=0.0):
    """等角投影のサイコロ1個を RGBA で返す。top/left/right は見える3面の目（向かい合う面は合計7）。"""
    assert len({top, left, right, OPP[top], OPP[left], OPP[right]}) == 6, (top, left, right)
    S = size * SS
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    s = S * 0.40  # 立方体の辺
    cx, cy = S / 2, S / 2 + s * 0.08
    c30, s30 = math.cos(math.pi / 6), 0.5
    def R(p):  # 全体を少し回す
        x, y = p[0] - cx, p[1] - cy
        a = rot
        return (cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a))
    C = (cx, cy)
    Rr = (cx + s * c30, cy - s * s30)
    L = (cx - s * c30, cy - s * s30)
    T = (cx, cy - s)
    B = (cx, cy + s)
    BR = (cx + s * c30, cy + s * s30)
    BL = (cx - s * c30, cy + s * s30)
    faces = {
        'top': (C, (Rr[0] - C[0], Rr[1] - C[1]), (L[0] - C[0], L[1] - C[1])),
        'left': (L, (C[0] - L[0], C[1] - L[1]), (BL[0] - L[0], BL[1] - L[1])),
        'right': (C, (Rr[0] - C[0], Rr[1] - C[1]), (B[0] - C[0], B[1] - C[1])),
    }
    def mp(face, u, v):
        o, a, b = faces[face]
        return R((o[0] + a[0] * u + b[0] * v, o[1] + a[1] * u + b[1] * v))
    def quad(face, inset=0.0, k=12):
        # 角を丸めた面（単位正方形の角丸四角を写像）
        r = 0.13
        pts = []
        for (qx, qy, a0) in [(1 - r, r, -90), (1 - r, 1 - r, 0), (r, 1 - r, 90), (r, r, 180)]:
            for j in range(k + 1):
                a = math.radians(a0 + 90 * j / k)
                pts.append(mp(face, inset + (qx + r * math.cos(a)) * (1 - 2 * inset), inset + (qy + r * math.sin(a)) * (1 - 2 * inset)))
        return pts
    # 影
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([cx - s * 1.0, cy + s * 0.85, cx + s * 1.0, cy + s * 1.18], fill=(60, 30, 0, 70))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(S * 0.02)))
    # 外形（太い縁取り）
    outline = [R(p) for p in (T, Rr, BR, B, BL, L)]
    d.polygon(outline, fill=INK)
    w = int(S * 0.05)
    d.line(outline + [outline[0]], fill=INK, width=w, joint='curve')
    for (x, y) in outline: d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=INK)
    for face, n in (('top', top), ('left', left), ('right', right)):
        d.polygon(quad(face, 0.015), fill=FACES[face])
        # 面のハイライト（上面だけ少し明るい）
        for (u, v) in PIPS[n]:
            rr = 0.13 if n == 1 else 0.085
            col = RED if n == 1 else PIP
            d.polygon([mp(face, u + rr * math.cos(t), v + rr * math.sin(t)) for t in [2 * math.pi * j / 28 for j in range(28)]], fill=col)
    return im.resize((size, size), Image.LANCZOS)


def star(im, x, y, r, col=(255, 214, 80, 255)):
    d = ImageDraw.Draw(im)
    pts = []
    for j in range(8):
        a = math.pi / 4 * j - math.pi / 2
        rr = r if j % 2 == 0 else r * 0.32
        pts.append((x + rr * math.cos(a), y + rr * math.sin(a)))
    d.polygon(pts, fill=col, outline=INK, width=max(2, int(r * 0.12)))


def canvas(n=300):
    return Image.new('RGBA', (n, n), (0, 0, 0, 0))


def paste(base, im, x, y):
    base.alpha_composite(im, (int(x), int(y)))


def fx(name):
    p = OUT / f'fx_{name}.webp'
    return Image.open(p).convert('RGBA') if p.exists() else None


def main():
    # ダブルダイス
    c = canvas()
    paste(c, die(190, 5, 3, 1, rot=-0.18), 0, 70)
    paste(c, die(190, 4, 2, 6, rot=0.2), 110, 40)
    star(c, 250, 40, 20); star(c, 40, 60, 14)
    c.save(OUT / 'c_double.webp', quality=88)
    # トリプルダイス（ピラミッド）
    c = canvas()
    paste(c, die(160, 6, 2, 4, rot=-0.08), 0, 125)
    paste(c, die(160, 3, 1, 5, rot=0.1), 140, 125)
    paste(c, die(160, 5, 4, 1, rot=0.02), 70, 20)
    star(c, 262, 52, 18); star(c, 30, 70, 13)
    c.save(OUT / 'c_triple.webp', quality=88)
    # ぐんぐんダイス（4〜6）: 炎の上にサイコロ
    c = canvas()
    f = fx('flame')
    if f: paste(c, f.resize((300, 300)), 0, 0)
    paste(c, die(200, 6, 4, 5, rot=-0.25), 60, 30)
    c.save(OUT / 'c_high.webp', quality=88)
    # ちどりあしダイス（1〜3）: サイコロの上にかたつむり
    c = canvas()
    paste(c, die(210, 1, 2, 3, rot=0.12), 20, 85)
    f = fx('snail')
    if f: paste(c, f.resize((135, 135)), 160, 10)
    c.save(OUT / 'c_slow.webp', quality=88)
    # えらべるダイス: 手袋が指さすサイコロ
    c = canvas()
    paste(c, die(210, 3, 1, 2, rot=0.05), 70, 10)
    f = fx('glove')
    if f: paste(c, f.resize((150, 150)), 10, 150)
    star(c, 268, 210, 16)
    c.save(OUT / 'c_pick.webp', quality=88)
    # タイトル画面のサイコロ2個
    c = Image.new('RGBA', (720, 520), (0, 0, 0, 0))
    paste(c, die(380, 5, 3, 6, rot=-0.22), 20, 120)
    paste(c, die(330, 1, 2, 4, rot=0.28), 360, 20)
    c.save(OUT / 'title_dice.webp', quality=90)
    print('ok')


if __name__ == '__main__':
    main()
