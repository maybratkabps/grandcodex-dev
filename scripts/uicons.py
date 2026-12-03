#!/usr/bin/env python3
"""Ikon GrandCodex: ambil glyph "Uicons Regular Rounded" (Flaticon) yang DIPAKAI saja, lalu tulis sebagai sprite SVG
inline di index.html & login.html (di antara <!-- uicons:start --> dan <!-- uicons:end -->).

Ikon dipakai lewat:  <svg class="fi" aria-hidden="true"><use href="#fi-NAMA"/></svg>   (HTML)
                     fi("NAMA")                                                         (TypeScript, src/10_core.ts)
Nama = nama kelas Uicons tanpa awalan "fi-rr-" (lihat https://www.flaticon.com/uicons). Warna mengikuti currentColor.

Pakai:
  npm pack @flaticon/flaticon-uicons && tar xzf flaticon-uicons-*.tgz      # di folder sementara
  python3 scripts/uicons.py /path/ke/package/css/uicons-regular-rounded-*.woff2
Lisensi: Flaticon License — gratis dengan atribusi "Uicons by Flaticon" (tercantum di kaki menu & halaman login).
Butuh: fontTools (pip install fonttools brotli).
"""
import re, sys, pathlib
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parent.parent / "frontend"
HTML = {"public/index.html": ["public/index.html", "src"], "public/login.html": ["public/login.html", "public/js/login.js"]}
USE = re.compile(r'#fi-([a-z0-9-]+)|\bfi\("([a-z0-9-]+)"')
MARK = re.compile(r"<!-- uicons:start -->.*?<!-- uicons:end -->", re.S)


def used(paths):
    names = set()
    for p in paths:
        p = ROOT / p
        for f in (sorted(p.glob("*.ts")) if p.is_dir() else [p]):
            for a, b in USE.findall(f.read_text(encoding="utf-8")):
                names.add(a or b)
    return sorted(names)


def glyph_path(font, gs, name):
    g = "fi-rr-" + name
    if g not in gs:
        sys.exit(f"ikon tidak ada di Uicons Regular Rounded: {name}")
    em = font["head"].unitsPerEm
    s = 24 / em
    pen = SVGPathPen(gs, ntos=lambda v: ("%.2f" % v).rstrip("0").rstrip(".") or "0")
    gs[g].draw(TransformPen(pen, (s, 0, 0, -s, 0, font["hhea"].ascent * s)))
    return pen.getCommands()


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    font = TTFont(sys.argv[1])
    gs = font.getGlyphSet()
    for html, srcs in HTML.items():
        names = used(srcs)
        syms = "".join(f'<symbol id="fi-{n}" viewBox="0 0 24 24"><path d="{glyph_path(font, gs, n)}"/></symbol>' for n in names)
        block = ("<!-- uicons:start -->\n<!-- Uicons by Flaticon (https://www.flaticon.com/uicons) — dibuat oleh scripts/uicons.py, jangan disunting -->\n"
                 f'<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">{syms}</svg>\n<!-- uicons:end -->')
        f = ROOT / html
        t = f.read_text(encoding="utf-8")
        if not MARK.search(t):
            sys.exit(f"penanda <!-- uicons:start --> tidak ada di {html}")
        f.write_text(MARK.sub(lambda m: block, t), encoding="utf-8")
        print(f"{html}: {len(names)} ikon, {len(block) // 1024} KB")


if __name__ == "__main__":
    main()
