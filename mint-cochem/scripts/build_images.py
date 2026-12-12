#!/usr/bin/env python3
"""Erzeugt aus media/originals/ die ausgelieferten Bilder in public/img/.

Liest src/data/photos.json (zentrale Bildliste), setzt Forschungsbilder in
Schwarz-Weiß um, schneidet zu und schreibt pro Breite eine WebP-Datei sowie
eine JPEG-Rückfallebene. Ergebnis-Metadaten landen in
src/data/images.generated.json (Breiten, Seitenverhältnis, Grundton).

Aufruf:  npm run images      (Voraussetzung: Python 3 und Pillow)
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'media' / 'originals'
OUT = ROOT / 'public' / 'img'
OUT.mkdir(parents=True, exist_ok=True)
cfg = json.loads((ROOT / 'src' / 'data' / 'photos.json').read_text('utf-8'))['photos']
only = set(sys.argv[1:])
manifest_path = ROOT / 'src' / 'data' / 'images.generated.json'
manifest = json.loads(manifest_path.read_text('utf-8')) if manifest_path.exists() else {}


def to_bw(im: Image.Image, p: dict) -> Image.Image:
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255.0
    l = a[..., 0] * p.get('r', 0.3) + a[..., 1] * p.get('g', 0.59) + a[..., 2] * p.get('b', 0.11)
    l = np.clip(l, 0, 1) ** p.get('gamma', 1.0)
    c = p.get('contrast', 1.0)
    l = np.clip((l - 0.5) * c + 0.5, 0, 1)
    return Image.fromarray((l * 255 + 0.5).astype(np.uint8), 'L')


for pid, p in cfg.items():
    if only and pid not in only:
        continue
    im = Image.open(SRC / p['file'])
    if im.mode in ('RGBA', 'LA'):
        bg = Image.new('RGB', im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        im = bg
    W, H = im.size
    if 'crop' in p:
        x, y, w, h = p['crop']
        im = im.crop((round(x * W), round(y * H), round((x + w) * W), round((y + h) * H)))
    im = im.convert('RGB') if p.get('color') else to_bw(im, p.get('bw', {}))
    w0, h0 = im.size
    done = []
    for w in p['widths']:
        if w > w0:
            w = w0
        if w in done:
            continue
        h = round(h0 * w / w0)
        r = im.resize((w, h), Image.LANCZOS)
        if w < w0:
            r = r.filter(ImageFilter.UnsharpMask(radius=0.6, percent=40, threshold=2))
        q = 80 if p.get('color') else 78
        r.save(OUT / f'{pid}-{w}.webp', 'WEBP', quality=q, method=6)
        done.append(w)
    # JPEG-Rückfallebene in mittlerer Breite
    fb = done[min(1, len(done) - 1)]
    im.resize((fb, round(h0 * fb / w0)), Image.LANCZOS).convert('RGB').save(OUT / f'{pid}-{fb}.jpg', 'JPEG', quality=80, optimize=True, progressive=True)
    tone = np.asarray(im.convert('L').resize((1, 1), Image.BOX))[0, 0]
    manifest[pid] = {'width': w0, 'height': h0, 'widths': done, 'fallback': fb, 'tone': int(tone)}
    print(f'{pid}: {w0}x{h0} -> {done}')

manifest_path.write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + '\n', 'utf-8')
