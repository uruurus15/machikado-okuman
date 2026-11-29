# assets/raw/*.png → assets/img/*.webp（白背景を透過・トリミング・縮小）
# 使い方: C:\Users\hamuh\ComfyUI\.venv\Scripts\python.exe tools/process_art.py
import pathlib, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'assets' / 'raw', ROOT / 'assets' / 'img'
OUT.mkdir(parents=True, exist_ok=True)

def cutout(im, tol=28):
    a = np.asarray(im.convert('RGB')).astype(np.int16)
    dist = np.abs(255 - a).max(axis=2)          # 白からの距離
    near = dist < tol
    lab, n = ndimage.label(near)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    # 影っぽい薄い色も背景に（境界とつながる低彩度・高明度）
    soft = (dist < 60) & (a.max(axis=2) - a.min(axis=2) < 25)
    lab2, _ = ndimage.label(soft | bg)
    b2 = set(np.unique(np.concatenate([lab2[0], lab2[-1], lab2[:, 0], lab2[:, -1]]))) - {0}
    bg = np.isin(lab2, list(b2)) & soft | bg
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    al = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    rgba = im.convert('RGBA'); rgba.putalpha(al)
    bbox = al.point(lambda v: 255 if v > 20 else 0).getbbox()
    if bbox: rgba = rgba.crop(bbox)
    return rgba

def fit(im, size):
    im = im.copy(); im.thumbnail((size, size), Image.LANCZOS); return im

def main():
    only = set(sys.argv[1:])
    for p in sorted(RAW.glob('*.png')):
        n = p.stem
        if only and n not in only: continue
        im = Image.open(p)
        if n == 'title':
            im.convert('RGB').resize((1920, round(1920 * im.height / im.width)), Image.LANCZOS).save(OUT / 'title.webp', quality=82)
        elif n.startswith('bg_'):
            im.convert('RGB').resize((1100, 1100), Image.LANCZOS).save(OUT / f'{n}.webp', quality=78)
        elif n == 'cardback':
            im.convert('RGB').resize((300, 400), Image.LANCZOS).save(OUT / 'cardback.webp', quality=85)
        elif n.startswith('ev'):
            fit(cutout(im), 300).save(OUT / f'{n}.webp', quality=86)
        elif n.startswith('av'):
            fit(cutout(im), 300).save(OUT / f'{n}.webp', quality=88)
        else:
            fit(cutout(im), 220).save(OUT / f'{n}.webp', quality=88)
        print('ok', n)
    # favicon
    if (OUT / 's_bank.webp').exists():
        Image.open(OUT / 's_bank.webp').resize((64, 64), Image.LANCZOS).save(ROOT / 'assets' / 'icon.png')

if __name__ == '__main__':
    main()
