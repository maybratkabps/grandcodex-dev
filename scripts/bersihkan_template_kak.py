#!/usr/bin/env python3
"""Siapkan template KAK untuk GrandCodex dari dokumen KAK Word (.docx).

- Gambar tanda tangan di blok tanda tangan DIBUANG (tempatnya dibiarkan kosong untuk tanda tangan basah) —
  dokumen yang dibuat aplikasi tidak boleh membawa tanda tangan seseorang secara otomatis.
- Font tersemat (word/fonts/*.odttf) dibuang: template dikirim ke browser tiap halaman dimuat; Times New Roman sudah standar.
- Kop (logo di header) dan semua gaya, penomoran, tabel tetap.

pakai: python3 scripts/bersihkan_template_kak.py <KAK asal.docx> database/seed/template/kak.docx
      python3 scripts/bersihkan_template_kak.py "Template Undangan.docx" database/seed/template/undangan.docx   (tabel terakhir = tanda tangan juga)
"""
import re, sys, zipfile
from xml.dom import minidom

src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
rels = zin.read("word/_rels/document.xml.rels").decode("utf8")
doc = zin.read("word/document.xml").decode("utf8")

# gambar di dalam tabel tanda tangan (tabel terakhir) = tanda tangan
last_tbl = doc.rfind("<w:tbl>")
sig_ids = set(re.findall(r'r:embed="(rId\d+)"', doc[last_tbl:]))
targets = {i: t for i, t in re.findall(r'<Relationship Id="(rId\d+)"[^>]*Target="([^"]+)"', rels)}
drop_media = {"word/" + targets[i] for i in sig_ids if i in targets}

def strip_runs(xml, ids):
    """buang <w:r> yang memuat r:embed salah satu ids (run gambar tanda tangan)"""
    n = 0
    while True:
        m = next((m for m in re.finditer(r'r:embed="(rId\d+)"', xml) if m.group(1) in ids), None)
        if not m:
            return xml, n
        a = max(xml.rfind("<w:r>", 0, m.start()), xml.rfind("<w:r ", 0, m.start()))
        b = xml.find("</w:r>", m.end()) + len("</w:r>")
        xml = xml[:a] + xml[b:]
        n += 1

doc, n = strip_runs(doc, sig_ids)
for i in sig_ids:
    rels = re.sub(r'<Relationship Id="%s"[^>]*/>' % i, "", rels)
minidom.parseString(doc.encode("utf8"))   # harus tetap XML yang sah

zout = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED)
for it in zin.infolist():
    name = it.filename
    if name in drop_media or name.startswith("word/fonts/"):
        continue
    data = zin.read(name)
    if name == "word/document.xml":
        data = doc.encode("utf8")
    elif name == "word/_rels/document.xml.rels":
        data = rels.encode("utf8")
    elif name == "word/fontTable.xml":
        data = re.sub(rb"<w:embed(Regular|Bold|Italic|BoldItalic)\b[^>]*/>", b"", data)
    elif name == "word/_rels/fontTable.xml.rels":
        data = re.sub(rb'<Relationship [^>]*Target="fonts/[^"]+"[^>]*/>', b"", data)
    elif name == "word/settings.xml":
        data = re.sub(rb"<w:(embedTrueTypeFonts|saveSubsetFonts)\b[^>]*/>", b"", data)
    zout.writestr(it, data)
zout.close()
print(f"{n} gambar tanda tangan dibuang ({', '.join(sorted(drop_media)) or '-'}); font tersemat dibuang → {dst}")
