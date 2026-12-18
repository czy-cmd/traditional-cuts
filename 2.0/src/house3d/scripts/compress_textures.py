#!/usr/bin/env python3
"""Compress the original courtyard PNG textures into WebP used by house3d.

Usage:
    python src/house3d/scripts/compress_textures.py [src_textures_dir] [out_dir]

Defaults:
    src_textures_dir = ../../../../中式古风四合院/中式古风四合院/public/textures (relative to this script)
    out_dir          = ../textures (i.e. src/house3d/textures)

Rules:
    - albedo / art: 1024px max, WebP quality 90 (sRGB, keeps crisp detail at 1440 wide)
    - normal maps : 1024px max, WebP quality 82 (noisy; keep resolution, near-lossless look)
    - roughness / puddle maps: 512px max (only low-frequency mask data), quality 75
    - alpha sprites (leaves): 512px, quality 82
The original project is never modified.
"""
import io
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SRC = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..', '中式古风四合院', '中式古风四合院', 'public', 'textures'))
DEFAULT_OUT = os.path.normpath(os.path.join(HERE, '..', 'textures'))

ALBEDO_1024 = {
    'bluestone_albedo', 'brick_albedo', 'floor_int_albedo', 'plaster_albedo',
    'rock_albedo', 'rooftile_albedo', 'wood_ext_albedo', 'wood_int_albedo',
}
KEEP = {
    'screen_art': ('art', 1024, 88),
    'painting_landscape': ('art', 1024, 88),
    'porcelain_bw': ('albedo', 512, 92),
    'koi_gold': ('albedo', 512, 90),
    'koi_kohaku': ('albedo', 512, 90),
    'koi_sanke': ('albedo', 512, 90),
    'bamboo_leaf': ('alpha', 512, 84),
    'tree_leaf': ('alpha', 512, 84),
    'bamboo_albedo': ('albedo', 512, 88),
    'bark_albedo': ('albedo', 512, 88),
    'ricepaper_albedo': ('albedo', 512, 88),
}


def rule_for(name: str):
    if name in KEEP:
        return KEEP[name]
    if name in ALBEDO_1024:
        return ('albedo', 1024, 90)
    if name.endswith('_normal'):
        return ('normal', 1024, 82)
    if name.endswith('_roughness'):
        return ('roughness', 512, 75)
    if name.endswith('_puddle'):
        return ('mask', 512, 75)
    return ('albedo', 1024, 90)


def main():
    src = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
    out = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUT
    os.makedirs(out, exist_ok=True)
    total_in = total_out = 0
    rows = []
    for fn in sorted(os.listdir(src)):
        if not fn.lower().endswith('.png'):
            continue
        name = fn[:-4]
        kind, size, q = rule_for(name)
        im = Image.open(os.path.join(src, fn))
        w, h = im.size
        if max(w, h) > size:
            r = size / max(w, h)
            im = im.resize((max(1, round(w * r)), max(1, round(h * r))), Image.LANCZOS)
        if im.mode not in ('RGB', 'RGBA', 'L'):
            im = im.convert('RGBA' if 'A' in im.mode else 'RGB')
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=q, method=6)
        data = buf.getvalue()
        with open(os.path.join(out, name + '.webp'), 'wb') as f:
            f.write(data)
        total_in += os.path.getsize(os.path.join(src, fn))
        total_out += len(data)
        rows.append((name, kind, f'{im.size[0]}x{im.size[1]}', q, len(data)))
    for name, kind, dim, q, n in rows:
        print(f'{name:24s} {kind:9s} {dim:9s} q{q:<3d} {n / 1024:7.1f} KB')
    print(f'--- {len(rows)} textures: {total_in / 1024:.0f} KB -> {total_out / 1024:.0f} KB (webp)')


if __name__ == '__main__':
    main()
