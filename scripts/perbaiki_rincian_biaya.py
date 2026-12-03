"""Rapikan tata letak template rincian_biaya.docx.
pakai: python3 scripts/perbaiki_rincian_biaya.py <asal.docx> <hasil.docx>"""
import sys, re, copy, zipfile
from lxml import etree

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
XML = "http://www.w3.org/XML/1998/namespace"
NS = {"w": W}
q = lambda n: "{%s}%s" % (W, n)
src, dst = sys.argv[1], sys.argv[2]

zin = zipfile.ZipFile(src)
root = etree.fromstring(zin.read("word/document.xml"))
body = root.find("w:body", NS)


def kids(e, n): return [c for c in e if c.tag == q(n)]
def txt(e): return "".join(t.text or "" for t in e.iter(q("t")))
def up(e, n):
    while e is not None and e.tag != q(n): e = e.getparent()
    return e
def el(tag, **attrs):
    x = etree.Element(q(tag))
    for k, v in attrs.items(): x.set(q(k), str(v))
    return x
def ppr(p):
    x = p.find("w:pPr", NS)
    if x is None: x = el("pPr"); p.insert(0, x)
    return x
PPR_ORDER = ["pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl", "numPr", "suppressLineNumbers", "pBdr", "shd", "tabs",
             "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct", "topLinePunct", "autoSpaceDE", "autoSpaceDN", "bidi", "adjustRightInd",
             "snapToGrid", "spacing", "ind", "contextualSpacing", "mirrorIndents", "suppressOverlap", "jc", "textDirection", "textAlignment",
             "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr", "sectPr", "pPrChange"]
def set_ppr(p, tag, **attrs):
    """pasang/ganti anak pPr pada urutan skema yang benar"""
    pp = ppr(p)
    for o in kids(pp, tag): pp.remove(o)
    if attrs is None: return
    n = el(tag, **attrs); i = PPR_ORDER.index(tag)
    for k, c in enumerate(pp):
        name = etree.QName(c).localname
        if name in PPR_ORDER and PPR_ORDER.index(name) > i: pp.insert(k, n); return
    pp.append(n)
def drop_ppr(p, tag):
    pp = ppr(p)
    for o in kids(pp, tag): pp.remove(o)
def mark_rpr(p):
    pp = p.find("w:pPr", NS); r = pp.find("w:rPr", NS) if pp is not None else None
    return copy.deepcopy(r) if r is not None else None
def run(text, rpr=None):
    r = el("r")
    if rpr is not None: r.append(copy.deepcopy(rpr))
    t = el("t"); t.text = text; t.set("{%s}space" % XML, "preserve"); r.append(t)
    return r
def page_break_run():
    r = el("r"); r.append(el("br", type="page")); return r
def break_before(p):
    """mulai halaman baru tepat di paragraf ini (tanpa baris kosong tambahan)"""
    pp = p.find("w:pPr", NS)
    p.insert(1 if pp is not None else 0, page_break_run())
def lstrip_para(p):
    """buang spasi di awal paragraf (perataan dengan spasi)"""
    for t in p.iter(q("t")):
        s = (t.text or "").lstrip(" ")
        if s == "" and (t.text or "") != "": t.getparent().getparent().remove(t.getparent()); continue
        t.text = s; break
def regrid(tbl, grid):
    g = tbl.find("w:tblGrid", NS)
    for c, w in zip(kids(g, "gridCol"), grid): c.set(q("w"), str(w))
    for tr in kids(tbl, "tr"):
        i = 0
        for tc in kids(tr, "tc"):
            pr = tc.find("w:tcPr", NS); gs = pr.find("w:gridSpan", NS)
            n = int(gs.get(q("val"))) if gs is not None else 1
            pr.find("w:tcW", NS).set(q("w"), str(sum(grid[i:i + n]))); i += n
        assert i == len(grid), (i, len(grid))
    tbl.find("w:tblPr/w:tblW", NS).set(q("w"), str(sum(grid)))


top = list(body)
tbls = [x for x in top if x.tag == q("tbl")]
assert len(tbls) == 3, len(tbls)
tRiil, tRinc, tSign = tbls

# ---------- 1. Kuitansi: tabel sendiri, selebar area cetak ----------
row0 = kids(tRiil, "tr")[0]; cell0 = kids(row0, "tc")[0]
tKui = cell0.find("w:tbl", NS)
lead = [p for p in kids(cell0, "p") if "Yang bertanda tangan" in txt(p)][0]
cell0.remove(tKui); body.insert(body.index(tRiil), tKui)
tKui.find("w:tblPr/w:tblInd", NS).set(q("w"), tRiil.find("w:tblPr/w:tblInd", NS).get(q("w")))
regrid(tKui, [2900, 250, 400, 160, 3407, 3584, 99])          # dulu 11199 (melewati tepi kertas) → 10800, tiga kolom tanda tangan sama lebar
for p in tKui.iter(q("p")):
    s = txt(p)
    if s.strip() == "KABUPATEN MAYBRAT": lstrip_para(p); set_ppr(p, "ind", left=1260)
    elif "TGL_PERGI" in "".join(i.text or "" for i in p.iter(q("instrText"))): lstrip_para(p)

# ---------- 2. Daftar Pengeluaran Riil: halaman baru ----------
cell0.remove(lead); body.insert(body.index(tRiil), lead); tRiil.remove(row0)
for r in kids(lead, "r"):
    if r.find("w:tab", NS) is not None and not txt(r): lead.remove(r)
drop_ppr(lead, "tabs"); set_ppr(lead, "spacing", before=0, after=120, line=276, lineRule="auto")
break_before(lead)

# nomor urut otomatis → teks biasa (ukuran & huruf sama dengan baris lain, di Word maupun pratinjau)
START = {"7": 1, "8": 2, "9": 1}; count = {}
for p in list(root.iter(q("p"))):
    pp = p.find("w:pPr", NS); num = pp.find("w:numPr", NS) if pp is not None else None
    if num is None: continue
    nid = num.find("w:numId", NS).get(q("val")); k = count.get(nid, START.get(nid, 1)); count[nid] = k + 1
    pp.remove(num); drop_ppr(p, "pStyle"); drop_ppr(p, "contextualSpacing")
    p.append(run("%d." % k, mark_rpr(p)))

# "1. Uang Penginapan | n malam | @tarif" → satu sel (kolom pertama terlalu sempit, teks terlipat)
t = [x for x in tRiil.iter(q("t")) if x.text == "Uang Penginapan"][0]
tr = up(t, "tr"); cs = kids(tr, "tc"); a, b, c = cs[1], cs[2], cs[3]
pa = kids(a, "p")[0]; rp = kids(pa, "r")[0].find("w:rPr", NS)
for other in (b, c):
    pa.append(run(" ", rp))
    for n in list(kids(other, "p")[0]):
        if n.tag != q("pPr"): pa.append(n)
    tr.remove(other)
apr = a.find("w:tcPr", NS)
apr.find("w:tcW", NS).set(q("w"), str(1350 + 1740 + 2079)); apr.find("w:gridSpan", NS).set(q("val"), "6")
bo = apr.find("w:tcBorders", NS)
for x in kids(bo, "right"): bo.remove(x)

# pernyataan no. 2: kotak tabel bersarang → paragraf biasa seperti no. 1
t1 = [p for p in tRiil.iter(q("p")) if txt(p).startswith("Biaya transpor pegawai")][0]
t2 = [p for p in tRiil.iter(q("p")) if txt(p).startswith("Jumlah uang tersebut")][0]
cell = up(up(t2, "tbl"), "tc"); new = copy.deepcopy(t1)
[x for x in new.iter(q("t"))][0].text = txt(t2)
for n in list(cell):
    if n.tag != q("tcPr"): cell.remove(n)
cell.append(new)
for p in (t1, new): set_ppr(p, "jc", val="both")

# ---------- 3. Rincian Perhitungan Biaya: halaman baru ----------
title = [p for p in kids(body, "p") if txt(p).startswith("RINCIAN PERHITUNGAN")][0]
for p in list(body)[body.index(tRiil) + 1: body.index(title)]: body.remove(p)
break_before(title); set_ppr(title, "spacing", before=0, after=60)

for p in tRinc.iter(q("p")):
    s = txt(p); pp = p.find("w:pPr", NS); ind = pp.find("w:ind", NS) if pp is not None else None
    if ind is not None and ind.get(q("hanging")) == "1080":                     # nilai "Jumlah": rata kanan seperti baris lain
        set_ppr(p, "ind", right=120, rightChars=60); set_ppr(p, "jc", val="right")
    elif re.fullmatch(r"\s+0", s):                                                # nilai penginapan "0"
        lstrip_para(p); set_ppr(p, "jc", val="right")
    elif s.startswith("    "):                                                    # diratakan dengan spasi → perataan sungguhan
        lstrip_para(p)
        if s.strip() == "PERHITUNGAN SPD RAMPUNG": set_ppr(p, "ind", left=1066); set_ppr(p, "spacing", before=120, after=0)
        else: set_ppr(p, "jc", val="center")

# ---------- 4. Surat Pernyataan: halaman baru, identitas dalam tabel tanpa garis ----------
sp = [p for p in kids(body, "p") if txt(p).strip() == "SURAT PERNYATAAN"][0]
for p in list(body)[body.index(tRinc) + 1: body.index(sp)]: body.remove(p)
break_before(sp)

ps = list(body)[body.index(sp) + 1: body.index(tSign)]
ids = [p for p in ps if re.match(r"\s*(Nama|NIP|Pangkat/Golongan|Jabatan|Unit Kerja)\b", txt(p))]
assert len(ids) == 5, [txt(p) for p in ids]
for p in ps:                                                                    # tab sisa di akhir baris
    if p in ids: continue
    for r in kids(p, "r"):
        if r.find("w:tab", NS) is not None and not txt(r): p.remove(r)

COLS = [2880, 283, 6400]
tb = el("tbl"); pr = el("tblPr"); tb.append(pr)
pr.append(el("tblW", w=sum(COLS), type="dxa")); pr.append(el("tblInd", w=720, type="dxa"))
bd = el("tblBorders"); pr.append(bd)
for side in ("top", "left", "bottom", "right", "insideH", "insideV"): bd.append(el(side, val="nil"))
pr.append(el("tblLayout", type="fixed"))
mar = el("tblCellMar"); pr.append(mar)
for side, w in (("top", 0), ("left", 0), ("bottom", 0), ("right", 108)): mar.append(el(side, w=w, type="dxa"))
gr = el("tblGrid"); tb.append(gr)
for w in COLS: gr.append(el("gridCol", w=w))

def cell_of(width, base, content):
    tc = el("tc"); tp = el("tcPr"); tp.append(el("tcW", w=width, type="dxa")); tc.append(tp)
    p = el("p"); pp = copy.deepcopy(base.find("w:pPr", NS)); p.append(pp); tc.append(p)
    set_ppr(p, "jc", val="left")
    for n in content: p.append(n)
    return tc

for p in ids:
    rpr = kids(p, "r")[0].find("w:rPr", NS); label, value, seen = "", [], False
    for r in kids(p, "r"):
        t = r.find("w:t", NS)
        if not seen:
            if t is not None and (t.text or "").lstrip().startswith(":"):
                seen = True; rest = t.text.lstrip()[1:].lstrip()
                if rest: value.append(run(rest, rpr))
            elif t is not None: label += t.text or ""
        elif not (r.find("w:tab", NS) is not None and len(r) <= 2 and r.find("w:t", NS) is None): value.append(r)
    assert seen, txt(p)
    row = el("tr")
    row.append(cell_of(COLS[0], p, [run(label.strip(), rpr)])); row.append(cell_of(COLS[1], p, [run(":", rpr)])); row.append(cell_of(COLS[2], p, value))
    tb.append(row)
body.insert(body.index(ids[0]), tb)
for p in ids: body.remove(p)

# ---------- 5. buang paragraf kosong & pemisah halaman di ujung (penyebab halaman kosong) ----------
sect = kids(body, "sectPr")[-1]; tail = list(body)[body.index(tSign) + 1: body.index(sect)]
keep = [n for n in tail if n.tag != q("p")]                                     # bookmarkEnd dsb.
for n in tail:
    if n.tag == q("p"): body.remove(n)
last = el("p"); set_ppr(last, "spacing", before=0, after=0, line=240, lineRule="auto"); body.insert(body.index(sect), last)

# ---------- styles.xml: huruf bawaan dokumen = huruf gaya Normal (Times New Roman) ----------
# Word sudah memakai Times New Roman (gaya Normal); pratinjau membaca huruf bawaan dokumen (Calibri) → disamakan
sroot = etree.fromstring(zin.read("word/styles.xml"))
rf = sroot.find("w:docDefaults/w:rPrDefault/w:rPr/w:rFonts", NS)
for a in ("asciiTheme", "hAnsiTheme", "cstheme"):
    if rf.get(q(a)) is not None: del rf.attrib[q(a)]
for a in ("ascii", "hAnsi", "cs"): rf.set(q(a), "Times New Roman")

out = zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED)
head = b'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
for item in zin.infolist():
    data = zin.read(item.filename)
    if item.filename == "word/document.xml": data = head + etree.tostring(root, encoding="UTF-8")
    elif item.filename == "word/styles.xml": data = head + etree.tostring(sroot, encoding="UTF-8")
    out.writestr(item, data)
out.close()
print("ok →", dst)
