#!/usr/bin/env python3
"""Buat template Laporan Instruktur (laporan_instruktur.docx) dari contoh laporan Inda yang sudah terisi.

- Data contoh di halaman pertama & blok tanda tangan diganti penanda [ … ] yang diisi aplikasi
  ([PERAN], [KELAS], [NAMA KEGIATAN], [Tempat, Tanggal Surat], [Nama Pelatihan], [Kepada], [Nama Kegiatan],
  [Peran Singkat], [Nama Instruktur], [NIP], [Unit Kerja], [Tempat Pelatihan], [Waktu Pelatihan], [Jumlah Peserta], [Peran]).
- Tabel Lampiran 1–3: baris judul/kepala tetap, SATU baris data dikosongkan sebagai contoh gaya, sisanya dibuang.
- Tabel Lampiran 4 (jadwal): baris kepala + satu baris hari + satu baris acara.
- Lampiran 5: satu judul hari + satu paragraf foto (gambar diganti kotak putih kecil sebagai cetakan), foto lain dibuang.
- Font tersemat dibuang. Tidak ada tanda tangan / stempel di contoh.

pakai: python3 scripts/buat_template_instruktur.py "<9106_Laporan Inda SKP.docx>" database/seed/template/laporan_instruktur.docx
"""
import re, sys, zipfile
from xml.dom import minidom

src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
doc = zin.read("word/document.xml").decode("utf8")
rels = zin.read("word/_rels/document.xml.rels").decode("utf8")

T_RE = re.compile(r'(<w:t(?:\s[^>]*)?>)([^<]*)(</w:t>)')

def ganti(par, lama, baru):
    """ganti teks `lama` (boleh terpecah di beberapa <w:t>) dengan `baru` di satu paragraf (string XML)"""
    ts = list(T_RE.finditer(par)); full = "".join(m.group(2) for m in ts)
    a = full.find(lama)
    if a < 0: raise SystemExit(f"teks tidak ditemukan: {lama!r} di {full[:80]!r}")
    b = a + len(lama); out = []; pos = 0; acc = 0; dipasang = False
    for m in ts:
        t = m.group(2); s0, s1 = acc, acc + len(t); acc = s1
        if s1 <= a or s0 >= b: nt = t
        else:
            pre = t[:max(0, a - s0)] if s0 < a else ""
            post = t[b - s0:] if s1 > b else ""
            nt = pre + ("" if dipasang else baru) + post; dipasang = True
        tag = m.group(1)
        if 'xml:space' not in tag: tag = tag.replace('<w:t', '<w:t xml:space="preserve"', 1)
        out.append(par[pos:m.start()] + tag + nt + m.group(3)); pos = m.end()
    return "".join(out) + par[pos:]

body_i = doc.index("<w:body>")
head, body = doc[:body_i], doc[body_i:]
EL = re.compile(r'<w:tbl>.*?</w:tbl>|<w:p[ >].*?</w:p>|<w:p/>', re.S)
els = [[m.start(), m.end(), m.group(0)] for m in EL.finditer(body)]
teks = lambda s: "".join(m.group(2) for m in T_RE.finditer(s))

# ---- halaman pertama ----
aturan = [
    (r'^LAPORAN INSTRUKTUR', [("INSTRUKTUR DAERAH", "[PERAN]"), ("PETUGAS", "[KELAS]")]),
    (r'^\s*SURVEI INDUSTRI', [("SURVEI INDUSTRI PENGOLAHAN, PERTAMBANGAN, ENERGI DAN KONSTRUKSI TAHUN 2025", "[NAMA KEGIATAN]")]),
    (r'^Perihal', [("Maybrat, 18 Maret 2025", "[Tempat, Tanggal Surat]")]),
    (r'^\s*Petugas Survei Kesejahteraan', [("Petugas Survei Kesejahteraan Petani", "[Nama Pelatihan]")]),
    (r'^Kepala BPS Kabupaten Maybrat$', [("Kepala BPS Kabupaten Maybrat", "[Kepada]")]),
    (r'^Bersama ini', [("Survei Industri Pengolahan, Pertambangan, Energi Dan Konstruksi", "[Nama Kegiatan]")]),
    (r'^Nama Inda', [("Inda", "[Peran Singkat]"), ("Rizky Bagus Hermawan", "[Nama Instruktur]")]),
    (r'^NIP\b', [("19960309 201802 1 001", "[NIP]")]),
    (r'^Unit Kerja', [("BPS Kabupaten Maybrat", "[Unit Kerja]")]),
    (r'^Tempat Pelatihan', [("Ruang rapat kantor BPS Maybrat", "[Tempat Pelatihan]")]),
    (r'^Waktu Pelatihan', [("17 Maret 2025", "[Waktu Pelatihan]")]),
    (r'^Jumlah Peserta', [("11", "[Jumlah Peserta]")]),
]
for e in els:
    if e[2].startswith("<w:tbl>"): continue
    t = teks(e[2]).strip()
    for pola, gg in aturan:
        if re.search(pola, t):
            for lama, baru in gg: e[2] = ganti(e[2], lama, baru)
            break

# ---- tabel ----
ROW = re.compile(r'<w:tr[ >].*?</w:tr>', re.S)
def kosongkan(row):
    return T_RE.sub(lambda m: m.group(1) + m.group(3), row)
tbls = [e for e in els if e[2].startswith("<w:tbl>")]
assert len(tbls) == 5, len(tbls)
# 0: tanda tangan
s = tbls[0][2]
for p in re.findall(r'<w:p[ >].*?</w:p>', s, re.S):
    t = teks(p); q = p
    if "Instruktur" in t: q = ganti(q, t.strip(), "[Peran]")
    elif t.strip().startswith("("): q = ganti(q, t.strip(), "([Nama Instruktur])")
    elif t.strip().startswith("NIP"): q = ganti(q, "19960309 201802 1 001", "[NIP]")
    s = s.replace(p, q, 1)
tbls[0][2] = s
def pangkas(tbl, simpan_kepala, contoh_idx):
    rows = list(ROW.finditer(tbl)); keep = rows[:simpan_kepala]
    proto = [kosongkan(rows[i].group(0)) for i in contoh_idx]
    awal, akhir = rows[0].start(), rows[-1].end()
    return tbl[:awal] + "".join(r.group(0) for r in keep) + "".join(proto) + tbl[akhir:]
tbls[1][2] = pangkas(tbls[1][2], 3, [3])     # biodata: kosong, kepala, (1)…(5), contoh
tbls[2][2] = pangkas(tbls[2][2], 2, [2])     # nilai: kepala, (1)…(3), contoh
tbls[3][2] = pangkas(tbls[3][2], 4, [4])     # masalah: judul, kosong, kepala, (1)…(3), contoh
tbls[4][2] = pangkas(tbls[4][2], 1, [1, 2])  # jadwal: kepala, baris hari, baris acara

# ---- Lampiran 5: satu judul hari + satu foto ----
i5 = next(i for i, e in enumerate(els) if teks(e[2]).strip() == "DOKUMENTASI PELATIHAN")
foto_i = [i for i, e in enumerate(els) if i > i5 and "a:blip" in e[2]]
hari_i = [i for i, e in enumerate(els) if i > i5 and teks(e[2]).strip().startswith("HARI EFEKTIF")]
simpan = {i5, hari_i[0], foto_i[0]}
els[hari_i[0]][2] = ganti(els[hari_i[0]][2], "HARI EFEKTIF PERTAMA", "[Judul Hari]")
blip_pertama = re.search(r'r:embed="(rId\d+)"', els[foto_i[0]][2]).group(1)
# paragraf foto cetakan bisa memuat beberapa gambar: sisakan run gambar pertama saja
runs = list(re.finditer(r'<w:r[ >](?:(?!<w:r[ >]).)*?</w:r>', els[foto_i[0]][2], re.S))
p = els[foto_i[0]][2]
for r in reversed(runs):
    m = re.search(r'r:embed="(rId\d+)"', r.group(0))
    if m and m.group(1) != blip_pertama: p = p[:r.start()] + p[r.end():]
els[foto_i[0]][2] = p
for i, e in enumerate(els):
    if i > i5 and i not in simpan and "<w:sectPr" not in e[2]: e[2] = ""

# ---- rakit ulang body ----
out, pos = [], 0
for a, b, s in els: out.append(body[pos:a]); out.append(s); pos = b
body = "".join(out) + body[pos:]
doc = head + body
minidom.parseString(doc.encode("utf8"))

# relasi gambar: hanya gambar cetakan yang tersisa (diganti kotak putih 8×8 px)
ids_dipakai = set(re.findall(r'r:embed="(rId\d+)"', doc))
assert ids_dipakai == {blip_pertama}, ids_dipakai
target = dict(re.findall(r'<Relationship Id="(rId\d+)"[^>]*Target="([^"]+)"', rels))
buang = set()
for rid, tgt in target.items():
    if tgt.startswith("media/") and rid not in ids_dipakai:
        rels = re.sub(r'<Relationship Id="%s"[^>]*/>' % rid, "", rels); buang.add("word/" + tgt)
JPEG_PUTIH = bytes.fromhex("ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080008000801011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbfcffd9")
zout = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED)
for it in zin.infolist():
    n = it.filename
    if n in buang or n.startswith("word/fonts/"): continue
    data = zin.read(n)
    if n == "word/document.xml": data = doc.encode("utf8")
    elif n == "word/_rels/document.xml.rels": data = rels.encode("utf8")
    elif n == "word/" + target[blip_pertama]: data = JPEG_PUTIH
    elif n == "word/fontTable.xml": data = re.sub(rb"<w:embed(Regular|Bold|Italic|BoldItalic)\b[^>]*/>", b"", data)
    elif n == "word/_rels/fontTable.xml.rels": data = re.sub(rb'<Relationship [^>]*Target="fonts/[^"]+"[^>]*/>', b"", data)
    elif n == "word/settings.xml": data = re.sub(rb"<w:(embedTrueTypeFonts|saveSubsetFonts)\b[^>]*/>", b"", data)
    elif n in ("docProps/core.xml", "docProps/app.xml"): data = re.sub(rb"<dc:creator>[^<]*</dc:creator>|<cp:lastModifiedBy>[^<]*</cp:lastModifiedBy>|<Company>[^<]*</Company>", b"", data)
    zout.writestr(it, data)
zout.close()
print(f"template instruktur → {dst} ({len(buang)} foto contoh dibuang)")
