#!/usr/bin/env python3
"""Siapkan template Laporan Perjalanan Dinas KOLEKTIF (ST Terlampir, > 1 petugas) dari "SPJ Konsul dan Rekon.docx".

- Foto dokumentasi contoh (SmartArt gambar di bawah "Lampiran Dokumentasi") DIBUANG beserta seluruh
  word/diagrams/* dan media yang hanya dipakai SmartArt — foto diisi aplikasi dari unggahan laporan.
- Font tersemat (bila ada) dibuang; kop (logo), margin, tabel identitas + blok tanda tangan, tabel uraian tetap.

pakai: python3 scripts/bersihkan_template_lapdin_kolektif.py "<SPJ Konsul dan Rekon.docx>" database/seed/template/laporan_perjalanan_kolektif.docx
"""
import re, sys, zipfile
from xml.dom import minidom

src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
rels = zin.read("word/_rels/document.xml.rels").decode("utf8")
doc = zin.read("word/document.xml").decode("utf8")
ctypes = zin.read("[Content_Types].xml").decode("utf8")

# paragraf berisi SmartArt (dgm:relIds) → dibuang utuh
n = 0
while True:
    m = re.search(r"dgm:relIds", doc)
    if not m:
        break
    a = max(doc.rfind("<w:p>", 0, m.start()), doc.rfind("<w:p ", 0, m.start()))
    b = doc.find("</w:p>", m.end()) + len("</w:p>")
    doc = doc[:a] + doc[b:]
    n += 1
minidom.parseString(doc.encode("utf8"))   # harus tetap XML yang sah

# relasi diagram dibuang; media yang tak lagi dirujuk document.xml ikut dibuang
rels = re.sub(r'<Relationship [^>]*Target="diagrams/[^"]+"[^>]*/>', "", rels)
used = set(re.findall(r'r:(?:embed|link|id)="(rId\d+)"', doc))
targets = dict(re.findall(r'<Relationship Id="(rId\d+)"[^>]*Target="([^"]+)"', rels))
for i, t in list(targets.items()):
    if t.startswith("media/") and i not in used:
        rels = re.sub(r'<Relationship Id="%s"[^>]*/>' % i, "", rels)
keep = {"word/" + t for t in re.findall(r'Target="(media/[^"]+)"', rels)}
drop = {n for n in zin.namelist() if n.startswith("word/media/") and not n.endswith("/") and n not in keep}
ctypes = re.sub(r'<Override PartName="/word/diagrams/[^"]+"[^>]*/>', "", ctypes)

zout = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED)
for it in zin.infolist():
    name = it.filename
    if name in drop or name.startswith("word/diagrams/") or name.startswith("word/fonts/"):
        continue
    data = zin.read(name)
    if name == "word/document.xml":
        data = doc.encode("utf8")
    elif name == "word/_rels/document.xml.rels":
        data = rels.encode("utf8")
    elif name == "[Content_Types].xml":
        data = ctypes.encode("utf8")
    elif name == "word/fontTable.xml":
        data = re.sub(rb"<w:embed(Regular|Bold|Italic|BoldItalic)\b[^>]*/>", b"", data)
    elif name == "word/settings.xml":
        data = re.sub(rb"<w:(embedTrueTypeFonts|saveSubsetFonts)\b[^>]*/>", b"", data)
    zout.writestr(it, data)
zout.close()
print(f"{n} SmartArt dokumentasi dibuang; media dibuang: {', '.join(sorted(drop)) or '-'} → {dst}")
