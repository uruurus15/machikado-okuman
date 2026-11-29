# k_*.webp の一覧画像: python tools/contact_k.py 出力パス
import sys
from pathlib import Path
from PIL import Image, ImageDraw
ROOT = Path(__file__).resolve().parent.parent
fs = sorted((ROOT / 'assets' / 'img').glob('k_*.webp'))
C = 10; S = 150
rows = (len(fs) + C - 1) // C
im = Image.new('RGB', (C * S, rows * (S + 16)), (235, 240, 230))
d = ImageDraw.Draw(im)
for k, f in enumerate(fs):
    x, y = (k % C) * S, (k // C) * (S + 16)
    t = Image.open(f).convert('RGBA'); t.thumbnail((S - 6, S - 6))
    im.paste(t, (x + 3, y + 3), t)
    d.text((x + 4, y + S), f.stem[2:], fill=(0, 0, 0))
im.save(sys.argv[1], quality=85)
print(len(fs))
