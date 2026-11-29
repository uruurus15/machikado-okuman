# 透過画像の切り抜き確認用の一覧（暗い背景）。tools/_contact.png に出力
import pathlib
from PIL import Image, ImageDraw
ROOT = pathlib.Path(__file__).resolve().parent.parent
IMG = ROOT / 'assets' / 'img'
files = [p for p in sorted(IMG.glob('*.webp')) if not p.stem.startswith(('bg_', 'title', 'cardback'))]
C, S = 10, 150
rows = (len(files) + C - 1) // C
sheet = Image.new('RGBA', (C * S, rows * (S + 18)), (40, 46, 60, 255))
d = ImageDraw.Draw(sheet)
for k, p in enumerate(files):
    im = Image.open(p).convert('RGBA'); im.thumbnail((S - 10, S - 10))
    x, y = (k % C) * S, (k // C) * (S + 18)
    sheet.alpha_composite(im, (x + (S - im.width) // 2, y + (S - im.height) // 2))
    d.text((x + 4, y + S + 2), p.stem, fill=(230, 230, 230, 255))
sheet.convert('RGB').save(ROOT / 'tools' / '_contact.png')
print(len(files))
