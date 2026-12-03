/* ================= DOCX generation ================= */
const WNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
/** simpul XML berupa elemen (nodeType 1) */
const isEl = (n: Node | null | undefined): n is Element => !!n && n.nodeType === 1;
const kids = (el: Node, name: string): Element[] => [...el.childNodes].filter((n): n is Element => isEl(n) && n.namespaceURI === WNS && n.localName === name);
/** leluhur terdekat (termasuk n sendiri) bernama `name` di namespace w: */
const upTo = (n: Node, name: string): Element | null => { for (let x: Node | null = n; x; x = x.parentNode) if (isEl(x) && x.namespaceURI === WNS && x.localName === name) return x; return null; };
const xmlOut = (doc: Document): string => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, "");
/* add rows to the Lampiran ST table when there are more than 5 members */
function growLampiran(doc: Document, n: number): void {
  if (n <= 5) return;
  const instr = [...doc.getElementsByTagNameNS(WNS, "instrText")].find(t => /NAMA_LAMPIRAN_5\b/.test(t.textContent));
  if (!instr) return;
  const tr = upTo(instr, "tr");
  if (!tr) return;
  let after: Element = tr;
  for (let i = 6; i <= n; i++){
    const c = tr.cloneNode(true) as Element;
    for (const t of c.getElementsByTagNameNS(WNS, "instrText")) t.textContent = t.textContent.replace(/_LAMPIRAN_5\b/g, "_LAMPIRAN_" + i);
    const firstCell = c.getElementsByTagNameNS(WNS, "tc")[0];
    if (firstCell) for (const t of firstCell.getElementsByTagNameNS(WNS, "t")) if (/^\s*5\.?\s*$/.test(t.textContent)) t.textContent = i + ".";
    after.parentNode!.insertBefore(c, after.nextSibling); after = c;
  }
}
const ROMAN = (n: number): string => { const v: [number, string][] = [[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]]; let s = ""; for (const [a, r] of v) while (n >= a){ s += r; n -= a; } return s; };
const cellText = (tc: Element): string => [...tc.getElementsByTagNameNS(WNS, "t")].map(t => t.textContent).join("").trim();
function setCellText(doc: Document, tc: Element, text: string, like?: Element | null): void {
  const p = tc.getElementsByTagNameNS(WNS, "p")[0]; if (!p) return;
  for (const r of [...kids(p, "r")]) p.removeChild(r);
  const ppr = kids(p, "pPr")[0]; if (ppr) for (const j of kids(ppr, "jc")) ppr.removeChild(j);   // rata kiri
  const r = doc.createElementNS(WNS, "w:r"), lr = like && like.getElementsByTagNameNS(WNS, "r")[0], rp = lr && kids(lr, "rPr")[0];
  if (rp) r.appendChild(rp.cloneNode(true));
  const t = doc.createElementNS(WNS, "w:t"); t.setAttribute("xml:space", "preserve"); t.textContent = text; r.appendChild(t); p.appendChild(r);
}
/* Lampiran SPPD: pakai versi template 5-kolom, jumlah blok "Tiba di / Berangkat dari" = jumlah kampung tujuan */
function fitSppd(doc: Document, kam: string[], base: string): void {
  /* tidak ada kampung yang dikenali di SK Transport → 4 blok tanda tangan kosong (tempat diisi tangan) */
  const n0 = kam.length, n = n0 || 4;
  const body = doc.getElementsByTagNameNS(WNS, "body")[0], nodes = [...body.childNodes];
  const marks = nodes.filter((x): x is Element => isEl(x) && x.localName === "p" && cellText(x) === "Lampiran SPPD");
  if (marks.length < 2) return;
  const i1 = nodes.indexOf(marks[0]), i2 = nodes.indexOf(marks[1]);
  const after = nodes.slice(i2 + 1).filter((x): x is Element => isEl(x) && x.localName === "tbl");
  const tStops = after[0], tEnd = after[1]; if (!tStops || !tEnd) return;
  // buang versi 10-kolom (antara penanda pertama dan kedua)
  for (const x of nodes.slice(i1, i2)) if (!(isEl(x) && x.localName === "p" && kids(x, "pPr")[0] && kids(kids(x, "pPr")[0], "sectPr")[0])) body.removeChild(x);
  const rows = kids(tStops, "tr"), isRoman = (tr: Element) => { const c = kids(tr, "tc")[0]; return c && /^[IVX]+\.$/.test(cellText(c)); };
  const groups: Element[][] = []; let g: Element[] | null = null;
  rows.forEach(tr => { if (isRoman(tr) && cellText(kids(tr, "tc")[0]) !== "I."){ g = [tr]; groups.push(g); } else if (g) g.push(tr); });
  if (!groups.length) return;
  // semua blok disalin dari blok II supaya lebar kolom seragam
  while (groups.length > 1){ for (const tr of groups.pop()!) tStops.removeChild(tr); }
  while (groups.length < n){ const cl = groups[0].map(tr => tr.cloneNode(true) as Element); for (const tr of cl) tStops.appendChild(tr); groups.push(cl); }
  const nameOf = (i: number): string => i < n ? (n0 ? "Kampung " + kam[i] : "") : base;
  // baris I: "Ke : kampung pertama"
  for (const tr of rows.slice(0, 6)){ const cs = kids(tr, "tc"), ix = cs.findIndex(c => cellText(c) === "Ke"); if (ix >= 0 && cs[ix + 2]){ setCellText(doc, cs[ix + 2], nameOf(0), cs[ix]); break; } }
  groups.forEach((grp, i) => {
    setCellText(doc, kids(grp[0], "tc")[0], ROMAN(i + 2) + ".", kids(grp[0], "tc")[0]);
    for (const tr of grp){
      const cs = kids(tr, "tc");
      cs.forEach((c, j) => { const t = cellText(c), v = cs[j + 2];
        if (!v || cellText(cs[j + 1] || c) !== ":") return;
        if (t === "Tiba di" || t === "Berangkat dari") setCellText(doc, v, nameOf(i), c);
        else if (t === "Ke") setCellText(doc, v, nameOf(i + 1), c);
      });
    }
  });
  // nomor bagian penutup: Tiba kembali, Catatan, Perhatian
  let k = n + 2;
  for (const tr of kids(tEnd, "tr")){ const c = kids(tr, "tc")[0]; if (c && /^[IVX]+\.$/.test(cellText(c))) setCellText(doc, c, ROMAN(k++) + ".", c); }
}
/* Lampiran SPPD: "Pada tanggal" berangkat (blok I) = tgl pergi, "Pada tanggal" tiba kembali = tgl pulang */
function fillSppdDates(doc: Document, pergi?: string, pulang?: string): void {
  const body = doc.getElementsByTagNameNS(WNS, "body")[0], nodes = [...body.childNodes];
  const start = nodes.findIndex(x => isEl(x) && x.localName === "p" && cellText(x) === "Lampiran SPPD"); if (start < 0) return;
  const end = nodes.findIndex((x, i) => i > start && (x.textContent || "").includes("KUITANSI"));
  for (const t of nodes.slice(start, end < 0 ? undefined : end).filter((x): x is Element => isEl(x) && x.localName === "tbl")){
    let mode: string | null | undefined = null, left = 0;
    for (const tr of kids(t, "tr")){
      const cs = kids(tr, "tc"), tx = cs.map(cellText);
      if (tx.includes("Berangkat Dari")){ mode = pergi; left = 4; }
      else if (tx.includes("Tiba kembali di")){ mode = pulang; left = 4; }
      if (left-- > 0 && mode){ const j = tx.indexOf("Pada tanggal"); if (j >= 0 && cs[j + 2] && tx[j + 1] === ":"){ setCellText(doc, cs[j + 2], mode, cs[j]); mode = null; } }
    }
  }
}
/* Lampiran SPPD (halaman 3): margin kiri/kanan disamakan dengan halaman Surat Tugas, semua tabel selebar area teks (indent 0,
   layout fixed), garis tegak utama (kolom nomor & batas tengah) tabel atas dan bawah disejajarkan, padding sel seragam,
   isi rata atas, baris tidak terpotong antarhalaman. */
const SPPD_PAD = { tb: 0, lr: 120 };   // 6pt kiri/kanan; atas/bawah 0 agar tinggi baris tanda tangan (tinggi tetap) & jumlah halaman tidak berubah
function normSppd(doc: Document): void {
  const body = doc.getElementsByTagNameNS(WNS, "body")[0], nodes = [...body.childNodes];
  const start = nodes.findIndex(x => isEl(x) && x.localName === "p" && cellText(x) === "Lampiran SPPD"); if (start < 0) return;
  const endI = nodes.findIndex((x, i) => i > start && isEl(x) && x.getElementsByTagNameNS(WNS, "sectPr").length > 0);
  const kw = nodes.findIndex((x, i) => i > start && (x.textContent || "").includes("KUITANSI"));   // template gabungan: berhenti sebelum dokumen biaya
  const sect = endI >= 0 ? (nodes[endI] as Element).getElementsByTagNameNS(WNS, "sectPr")[0] : null;
  const sect0 = doc.getElementsByTagNameNS(WNS, "sectPr")[0];
  const mar = (s: Element | null) => s ? kids(s, "pgMar")[0] : undefined, pgW = (s: Element | null) => +(s && kids(s, "pgSz")[0]?.getAttributeNS(WNS, "w") || 11906);
  const m0 = mar(sect0), m3 = mar(sect);
  if (m0 && m3 && sect !== sect0 && (kw < 0 || kw > endI)) for (const k of ["left", "right"]) m3.setAttributeNS(WNS, "w:" + k, m0.getAttributeNS(WNS, k) || "1440");
  const tw = pgW(sect) - +(m3?.getAttributeNS(WNS, "left") || 1440) - +(m3?.getAttributeNS(WNS, "right") || 1440);
  const stop = [endI, kw].filter(i => i >= 0).reduce((a, b) => Math.min(a, b), nodes.length);
  const tbls = nodes.slice(start, stop).filter((x): x is Element => isEl(x) && x.localName === "tbl");
  const mk = (n: string, a: Record<string, string> = {}, ...ch: Element[]): Element => { const e = doc.createElementNS(WNS, "w:" + n); for (const [k, v] of Object.entries(a)) e.setAttributeNS(WNS, "w:" + k, v); for (const c of ch) e.appendChild(c); return e; };
  const put = (pr: Element, el: Element, before: string[]): void => { const o = kids(pr, el.localName)[0]; if (o){ pr.replaceChild(el, o); return; } pr.insertBefore(el, [...pr.childNodes].find(n => isEl(n) && before.includes(n.localName)) || null); };
  const gridOf = (t: Element): Element[] => kids(kids(t, "tblGrid")[0] || t, "gridCol");
  /** skala lebar kolom; anchors = [indeks kolom terakhir sebelum garis, posisi garis] → tiap ruas diskala sendiri agar garis jatuh tepat di posisi itu */
  const scale = (w: number[], anchors: [number, number][]): number[] => {
    const pts: [number, number][] = [[-1, 0], ...anchors.sort((a, b) => a[0] - b[0]), [w.length - 1, tw]], out = w.slice();
    for (let k = 1; k < pts.length; k++){
      const [i0, p0] = pts[k - 1], [i1, p1] = pts[k], seg = w.slice(i0 + 1, i1 + 1), sum = seg.reduce((a, b) => a + b, 0) || 1;
      let acc = 0; seg.forEach((x, j) => { const v = j === seg.length - 1 ? (p1 - p0) - acc : Math.round(x * (p1 - p0) / sum); out[i0 + 1 + j] = v; acc += v; });
    }
    return out;
  };
  /* garis acuan dari tabel terlebar (blok I–V): akhir kolom nomor+spasi dan batas tengah (akhir kolom ke-7) */
  const ref = tbls.reduce<Element | null>((a, t) => !a || gridOf(t).length > gridOf(a).length ? t : a, null);
  const refW = ref ? scale(gridOf(ref).map(g => +(g.getAttributeNS(WNS, "w") || 0)), []) : [];
  const cum = (w: number[], i: number): number => w.slice(0, i + 1).reduce((a, b) => a + b, 0);
  const refNo = refW.length >= 8 ? cum(refW, 1) : 0, refMid = refW.length >= 8 ? cum(refW, 6) : 0;
  for (const t of tbls){
    const g = gridOf(t), w0 = g.map(x => +(x.getAttributeNS(WNS, "w") || 0));
    const w = t === ref ? refW : w0.length === 7 && refMid ? scale(w0, [[0, refNo], [3, refMid]]) : scale(w0, []);
    g.forEach((x, i) => x.setAttributeNS(WNS, "w:w", String(w[i])));
    const pr = kids(t, "tblPr")[0]; if (!pr) continue;
    for (const j of [...kids(pr, "jc"), ...kids(pr, "tblpPr"), ...kids(pr, "tblOverlap")]) pr.removeChild(j);   // tabel mengambang (tblpPr) → sebaris, ikut margin
    put(pr, mk("tblW", { w: String(tw), type: "dxa" }), ["jc", "tblCellSpacing", "tblInd", "tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook"]);
    put(pr, mk("tblInd", { w: "0", type: "dxa" }), ["tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook"]);
    put(pr, mk("tblLayout", { type: "fixed" }), ["tblCellMar", "tblLook"]);
    put(pr, mk("tblCellMar", {}, mk("top", { w: String(SPPD_PAD.tb), type: "dxa" }), mk("left", { w: String(SPPD_PAD.lr), type: "dxa" }), mk("bottom", { w: String(SPPD_PAD.tb), type: "dxa" }), mk("right", { w: String(SPPD_PAD.lr), type: "dxa" })), ["tblLook"]);
    for (const tr of kids(t, "tr")){
      for (const x of kids(tr, "tblPrEx")) tr.removeChild(x);
      const trPr = kids(tr, "trPr")[0] || tr.insertBefore(mk("trPr"), kids(tr, "tc")[0] || null);
      if (!kids(trPr, "cantSplit").length) trPr.insertBefore(mk("cantSplit"), trPr.firstChild);
      let gi = +(kids(trPr, "gridBefore")[0]?.getAttributeNS(WNS, "val") || 0);
      for (const tc of kids(tr, "tc")){
        const tp = kids(tc, "tcPr")[0] || tc.insertBefore(mk("tcPr"), tc.firstChild), sp = +(kids(tp, "gridSpan")[0]?.getAttributeNS(WNS, "val") || 1);
        put(tp, mk("tcW", { w: String(w.slice(gi, gi + sp).reduce((a, b) => a + b, 0)), type: "dxa" }), ["gridSpan", "hMerge", "vMerge", "tcBorders", "shd", "noWrap", "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark"]);
        put(tp, mk("vAlign", { val: "top" }), ["hideMark"]);
        gi += sp;
      }
    }
  }
}
/* ---------- A4 untuk semua dokumen keluaran: kertas 210 × 297 mm tegak, margin kecil 1,27 cm, isi ≤ 184,6 mm ---------- */
const A4 = { w: 11906, h: 16838, mar: 720 };   // twip (1 cm = 567 twip); margin kecil 1,27 cm (Word "Sempit"); area isi = 11906 − 2 × 720 = 10466 twip = 184,6 mm
const A4_TW = A4.w - 2 * A4.mar;
const A4_TW_LAMA = 11906 - 2 * 1134;   // area isi lama (margin 2 cm = 170 mm): tabel selebar itu ikut dilebarkan mengisi area baru
/** semua bagian (sectPr) → A4 tegak, margin kecil 1,27 cm (header/footer/gutter tetap). Lalu tabel tingkat atas yang lebih lebar dari
    170 mm (lebar kolom + indent) diperkecil proporsional, indent negatif dibuang; gambar inline yang lebih lebar ikut diperkecil. */
/** header yang memuat logo mengambang di atas margin atas (positionV relativeFrom="margin" negatif) → r:id → margin atas minimum (twip) */
async function a4Hdr(zip: Awaited<ReturnType<typeof JSZip.loadAsync>>): Promise<Record<string, number>> {
  const out: Record<string, number> = {}, rf = zip.file("word/_rels/document.xml.rels"); if (!rf) return out;
  const rels = new DOMParser().parseFromString(await rf.async("string"), "application/xml");
  for (const r of [...rels.getElementsByTagName("Relationship")]){
    if (!/\/header$/.test(r.getAttribute("Type") || "")) continue;
    const f = zip.file("word/" + (r.getAttribute("Target") || "").replace(/^\/?word\//, "")); if (!f) continue;
    let need = 0; for (const m of (await f.async("string")).matchAll(/<wp:positionV\s+relativeFrom="margin"\s*>\s*<wp:posOffset>\s*(-\d+)/g)) need = Math.max(need, Math.ceil(-Number(m[1]) / 635) + 284);
    if (need) out[r.getAttribute("Id") || ""] = need;
  }
  return out;
}
function a4Fit(doc: Document, hdr: Record<string, number> = {}): void {
  const mk = (n: string): Element => doc.createElementNS(WNS, "w:" + n);
  const geo0 = new Map<Element, { l: number; tw: number }>();   // geometri lama (twip) per section, untuk menggeser objek mengambang
  for (const s of [...doc.getElementsByTagNameNS(WNS, "sectPr")]){
    const sz0 = kids(s, "pgSz")[0], m0 = kids(s, "pgMar")[0], at = (e: Element | undefined, k: string, d: number): number => { const v = e?.getAttributeNS(WNS, k); return v ? +v : d; };
    const l0 = at(m0, "left", 1440); geo0.set(s, { l: l0, tw: at(sz0, "w", 11906) - l0 - at(m0, "right", 1440) });
    const sz = kids(s, "pgSz")[0] || s.insertBefore(mk("pgSz"), kids(s, "pgMar")[0] || null);
    sz.setAttributeNS(WNS, "w:w", String(A4.w)); sz.setAttributeNS(WNS, "w:h", String(A4.h)); sz.removeAttributeNS(WNS, "orient"); for (const a of [...sz.attributes]) if (a.localName === "orient") sz.removeAttributeNode(a);
    const mar = kids(s, "pgMar")[0] || s.insertBefore(mk("pgMar"), sz.nextSibling);
    for (const k of ["top", "right", "bottom", "left"]) mar.setAttributeNS(WNS, "w:" + k, String(A4.mar));
    for (const [k, v] of [["header", "567"], ["footer", "567"], ["gutter", "0"]]) if (!mar.getAttributeNS(WNS, k)) mar.setAttributeNS(WNS, "w:" + k, v);
  }
  const body = doc.getElementsByTagNameNS(WNS, "body")[0]; if (!body) return;
  /* logo / gambar mengambang di puncak halaman (posisi vertikal negatif terhadap margin atau paragraf pertama) dirancang untuk margin
     atas lama; dengan margin 1,27 cm ia keluar dari kertas → margin atas section itu dinaikkan secukupnya (gambar ≥ 5 mm dari tepi) */
  const LOGO_PAD = 284, grup: [ChildNode[], Element][] = []; let cur: ChildNode[] = [];
  for (const n of [...body.childNodes]){
    if (isEl(n) && n.namespaceURI === WNS && n.localName === "sectPr"){ grup.push([cur, n]); cur = []; continue; }
    cur.push(n);
    const sp = isEl(n) && n.localName === "p" && kids(n, "pPr")[0] ? kids(kids(n, "pPr")[0], "sectPr")[0] : undefined;
    if (sp){ grup.push([cur, sp]); cur = []; }
  }
  for (const [nodes, sp] of grup){
    let need = 0, awal = true;
    for (const hr of kids(sp, "headerReference")) need = Math.max(need, hdr[hr.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || ""] || 0);
    for (const n of nodes){
      if (!isEl(n)) continue;
      for (const an of [...n.getElementsByTagName("wp:anchor")]){
        const pv = [...an.childNodes].find((c): c is Element => isEl(c) && c.nodeName === "wp:positionV"), rel = pv?.getAttribute("relativeFrom") || "";
        const off = +(pv ? [...pv.childNodes].find(c => isEl(c) && c.nodeName === "wp:posOffset")?.textContent || 0 : 0);
        if (off < 0 && (rel === "margin" || (awal && (rel === "paragraph" || rel === "line")))) need = Math.max(need, Math.ceil(-off / 635) + LOGO_PAD);
      }
      if (n.localName === "tbl" || (n.textContent || "").trim()) awal = false;
    }
    const mar = kids(sp, "pgMar")[0];
    if (mar && need > +(mar.getAttributeNS(WNS, "top") || 0)) mar.setAttributeNS(WNS, "w:top", String(need));
    /* objek mengambang yang posisi mendatarnya angka tetap dari margin (kop "BADAN PUSAT STATISTIK", alamat): dulu di tengah area isi
       → tetap di tengah area isi baru; selain itu → tetap di tempat yang sama di kertas. Template yang sudah bermargin baru tidak berubah. */
    const g = geo0.get(sp), l1 = A4.mar, tw1 = A4_TW;
    if (g && (g.l !== l1 || g.tw !== tw1)) for (const n of nodes){
      if (!isEl(n)) continue;
      const geser = (x: number, w: number, tw0: number, tw: number, dl: number): number => Math.abs(x + w / 2 - tw0 / 2) <= tw0 * 0.04 ? (tw - w) / 2 : x + dl;
      for (const an of [...n.getElementsByTagName("wp:anchor")]){
        const ph = [...an.childNodes].find((c): c is Element => isEl(c) && c.nodeName === "wp:positionH"); if (!ph || !/^(margin|column)$/.test(ph.getAttribute("relativeFrom") || "")) continue;
        const po = [...ph.childNodes].find((c): c is Element => isEl(c) && c.nodeName === "wp:posOffset"), ex = [...an.childNodes].find((c): c is Element => isEl(c) && c.nodeName === "wp:extent"); if (!po || !ex) continue;
        po.textContent = String(Math.round(geser(+(po.textContent || 0), +(ex.getAttribute("cx") || 0), g.tw * 635, tw1 * 635, (g.l - l1) * 635)));
      }
      for (const v of [...n.getElementsByTagName("*")]){   // cadangan VML (mc:Fallback) untuk pembaca lama
        if (v.namespaceURI !== "urn:schemas-microsoft-com:vml") continue;
        const st = v.getAttribute("style") || ""; if (!/mso-position-horizontal-relative:\s*margin/.test(st)) continue;
        const ml = /margin-left:\s*(-?[\d.]+)pt/.exec(st), wd = /(?:^|;)\s*width:\s*([\d.]+)pt/.exec(st); if (!ml || !wd) continue;
        const x = geser(+ml[1], +wd[1], g.tw / 20, tw1 / 20, (g.l - l1) / 20);
        v.setAttribute("style", st.replace(ml[0], `margin-left:${Math.round(x * 10) / 10}pt`));
      }
    }
  }
  for (const t of kids(body, "tbl")){
    const pr = kids(t, "tblPr")[0], grid = kids(kids(t, "tblGrid")[0] || t, "gridCol"); if (!pr || !grid.length) continue;
    const w = grid.map(g => +(g.getAttributeNS(WNS, "w") || 0)), sum = w.reduce((a, b) => a + b, 0);
    const indEl = kids(pr, "tblInd")[0], ind = +(indEl?.getAttributeNS(WNS, "w") || 0);
    if (ind < 0 && indEl) indEl.setAttributeNS(WNS, "w:w", "0");
    const tblW = kids(pr, "tblW")[0];
    const penuh = sum >= A4_TW_LAMA * 0.92 && sum + Math.max(0, ind) < A4_TW - 2;   // tabel yang dirancang selebar area isi lama → dilebarkan mengikuti margin kecil
    if (!penuh && sum + Math.max(0, ind) <= A4_TW + 2){ if (tblW?.getAttributeNS(WNS, "type") === "dxa" && +(tblW.getAttributeNS(WNS, "w") || 0) > A4_TW) tblW.setAttributeNS(WNS, "w:w", String(sum)); continue; }
    const tgt = A4_TW - Math.max(0, ind), f = tgt / sum; let acc = 0;
    const nw = w.map((x, i) => { const v = i === w.length - 1 ? tgt - acc : Math.round(x * f); acc += v; return v; });
    grid.forEach((g, i) => g.setAttributeNS(WNS, "w:w", String(nw[i])));
    if (tblW){ tblW.setAttributeNS(WNS, "w:w", String(tgt)); tblW.setAttributeNS(WNS, "w:type", "dxa"); }
    for (const tr of kids(t, "tr")){
      let gi = +(kids(kids(tr, "trPr")[0] || tr, "gridBefore")[0]?.getAttributeNS(WNS, "val") || 0);
      for (const tc of kids(tr, "tc")){
        const tp = kids(tc, "tcPr")[0], sp = +(tp && kids(tp, "gridSpan")[0]?.getAttributeNS(WNS, "val") || 1), cw = tp && kids(tp, "tcW")[0];
        if (cw && (cw.getAttributeNS(WNS, "type") || "dxa") === "dxa") cw.setAttributeNS(WNS, "w:w", String(nw.slice(gi, gi + sp).reduce((a, b) => a + b, 0)));
        gi += sp;
      }
    }
  }
  /* gambar inline lebih lebar dari 170 mm (EMU: 1 twip = 635) → diperkecil dengan rasio tetap */
  const maxCx = A4_TW * 635;
  for (const ex of [...doc.getElementsByTagName("wp:extent")]){
    const cx = +(ex.getAttribute("cx") || 0), cy = +(ex.getAttribute("cy") || 0); if (cx <= maxCx || !cx) continue;
    const f = maxCx / cx, dr = ex.parentNode as Element;
    for (const e of [ex, ...[...dr.getElementsByTagName("a:ext")]]){ const a = +(e.getAttribute("cx") || 0), b = +(e.getAttribute("cy") || 0); if (a === cx && b === cy){ e.setAttribute("cx", String(Math.round(a * f))); e.setAttribute("cy", String(Math.round(b * f))); } }
  }
}
/* Rincian baris 5: "Uang penginapan di … malam @ …" + jumlahnya; lebih dari satu hotel → baris ditambah */
function fillHotel(doc: Document, F: StRecord): void {
  const RE = /^\s*Uang penginapan di\s+malam\s*@\s*$/;
  const t = [...doc.getElementsByTagNameNS(WNS, "t")].find(x => RE.test(x.textContent));
  if (!t) return;
  const tr = upTo(t, "tr");
  if (!tr) return;
  const hs: HotelX[] = F._hotels || [];
  const put = (row: Element, h: HotelX | undefined, first: boolean): void => {
    const tt = [...row.getElementsByTagNameNS(WNS, "t")].find(x => RE.test(x.textContent));
    if (tt && h){ tt.textContent = `Uang penginapan di ${h.t ? h.t + " " : ""}${h.l} malam @ ${rupiah(h.n)}`; tt.setAttribute("xml:space", "preserve"); }
    const cells = kids(row, "tc");
    if (!first && cells[0]) for (const x of cells[0].getElementsByTagNameNS(WNS, "t")) x.textContent = "";   // nomor "5." hanya di baris pertama
    const amt = cells.slice(2).map(c => [...c.getElementsByTagNameNS(WNS, "t")]).find(ts => ts.some(x => /^\s*0\s*$/.test(x.textContent)));
    if (amt){ const z = amt.find(x => /^\s*0\s*$/.test(x.textContent))!; z.textContent = z.textContent.replace("0", rupiah(h ? h.l * h.n : 0)); }
  };
  const extra = hs.slice(1).map(() => tr.cloneNode(true) as Element);
  put(tr, hs[0], true);
  let after: Element = tr;
  extra.forEach((row, i) => { put(row, hs[i + 1], false); after.parentNode!.insertBefore(row, after.nextSibling); after = row; });
}
/* Daftar Pengeluaran Riil: "2. Uang Transport Lokal" dan "3. Uang Transport Mobil Bandara" — judul + satu baris per rincian (keterangan, Rp, nilai) */
function fillRiil(doc: Document, F: StRecord): void {
  const t = [...doc.getElementsByTagNameNS(WNS, "t")].find(x => x.textContent.trim() === "Uang Transport Lokal");
  if (!t) return;
  const tr = upTo(t, "tr"), run = upTo(t, "r");
  if (!tr || !run) return;
  const rPr = kids(run, "rPr")[0] || null, lok: RiilRow[] = F._riilLok || [], bdr: RiilRow[] = F._riilBdr || [];
  const say = (tc: Element | undefined, text: string): void => {
    const p = tc?.getElementsByTagNameNS(WNS, "p")[0]; if (!p) return;
    for (const r of [...kids(p, "r")]) p.removeChild(r);
    if (text === "") return;
    const r = doc.createElementNS(WNS, "w:r"); if (rPr) r.appendChild(rPr.cloneNode(true));
    const x = doc.createElementNS(WNS, "w:t"); x.setAttribute("xml:space", "preserve"); x.textContent = text; r.appendChild(x); p.appendChild(r);
  };
  /* tiga sel uraian (nama · banyaknya · @tarif) digabung jadi satu supaya keterangan panjang muat → sel: [no, uraian, Rp, nilai, ket, …] */
  const wide = (row: Element): Element[] => {
    const cs = kids(row, "tc"); if (cs.length < 6) return cs;
    const part = cs.slice(1, 4), pr = kids(part[0], "tcPr")[0];
    if (pr){
      let w = 0, g = 0;
      for (const c of part){ const q = kids(c, "tcPr")[0], tw = q && kids(q, "tcW")[0], gs = q && kids(q, "gridSpan")[0]; w += Number(tw?.getAttributeNS(WNS, "w") || 0); g += Number(gs?.getAttributeNS(WNS, "val") || 1); }
      const tw = kids(pr, "tcW")[0]; if (tw) tw.setAttributeNS(WNS, "w:w", String(w));
      let gs = kids(pr, "gridSpan")[0]; if (!gs){ gs = doc.createElementNS(WNS, "w:gridSpan"); pr.insertBefore(gs, tw ? tw.nextSibling : pr.firstChild); }
      gs.setAttributeNS(WNS, "w:val", String(g));
      const bo = kids(pr, "tcBorders")[0]; if (bo) for (const x of kids(bo, "right")) bo.removeChild(x);   // garis kanan mengikuti sel terakhir yang digabung
    }
    row.removeChild(part[1]); row.removeChild(part[2]);
    return kids(row, "tc");
  };
  const noNum = (tc: Element | undefined): void => { for (const p of tc ? [...tc.getElementsByTagNameNS(WNS, "numPr")] : []) p.parentNode!.removeChild(p); };
  /* template lama: nomor baris dari daftar bernomor otomatis (numPr); template sekarang: nomor ditulis sebagai teks ("2.") */
  const auto = !!kids(tr, "tc")[0]?.getElementsByTagNameNS(WNS, "numPr").length;
  const detail = (row: RiilRow): Element => { const x = tr.cloneNode(true) as Element, cs = wide(x); noNum(cs[0]); if (!auto) say(cs[0], ""); say(cs[1], "- " + row[0].trim()); say(cs[2], "Rp."); say(cs[3], rupiah(num(row[1]))); return x; };
  const head2 = tr.cloneNode(true) as Element;                       // "3." — otomatis (numPr) atau ditulis di sini
  const out: Element[] = [...lok.map(detail), head2, ...bdr.map(detail)];
  const h2 = wide(head2); say(h2[1], "Uang Transport Mobil Bandara"); if (!auto) say(h2[0], "3."); wide(tr);
  let after: Element = tr;
  for (const x of out){ after.parentNode!.insertBefore(x, after.nextSibling); after = x; }
  if (lok.length || bdr.length) for (const x of doc.getElementsByTagNameNS(WNS, "t")) if (x.textContent.includes("pada angka 1 di atas")) x.textContent = x.textContent.replace("pada angka 1 di atas", "pada angka 1 s.d. 3 di atas");
}
/** ganti setiap MERGEFIELD «NAMA» dengan nilai F[NAMA] */
interface MergeFrame { instr: string; phase: "instr" | "res"; runs: Element[]; rPr: Element | null }
function fillDoc(doc: Document, F: StRecord): void {
  const runs = [...doc.getElementsByTagNameNS(WNS, "r")];
  const stack: MergeFrame[] = [];
  for (const r of runs){
    for (const fr of stack) fr.runs.push(r);
    for (const ch of [...r.childNodes]){
      if (!isEl(ch) || ch.namespaceURI !== WNS) continue;
      if (ch.localName === "fldChar"){
        const ty = ch.getAttributeNS(WNS, "fldCharType");
        if (ty === "begin") stack.push({ instr:"", phase:"instr", runs:[r], rPr:null });
        else if (ty === "separate" && stack.length) stack[stack.length-1].phase = "res";
        else if (ty === "end" && stack.length){
          const fr = stack.pop()!;
          const m = fr.instr.trim().match(/^MERGEFIELD\s+"?([^\s"\\]+)/i);
          if (!m) continue;
          const val = m[1] in F ? String(F[m[1]] ?? "") : "";
          const nr = doc.createElementNS(WNS, "w:r");
          const rp = fr.rPr || kids(fr.runs[0], "rPr")[0];
          if (rp){ const c = rp.cloneNode(true) as Element; for (const h of kids(c, "highlight")) c.removeChild(h); nr.appendChild(c); }
          val.split("\n").forEach((line, i) => {
            if (i) nr.appendChild(doc.createElementNS(WNS, "w:br"));
            const t = doc.createElementNS(WNS, "w:t"); t.setAttribute("xml:space", "preserve"); t.textContent = line; nr.appendChild(t);
          });
          const first = fr.runs[0]; first.parentNode!.insertBefore(nr, first);
          for (const x of new Set(fr.runs)) if (x.parentNode) x.parentNode.removeChild(x);
          for (const o of stack) o.runs.push(nr);
        }
      } else if (ch.localName === "instrText" && stack.length && stack[stack.length-1].phase === "instr"){
        stack[stack.length-1].instr += ch.textContent;
      } else if (ch.localName === "t" && stack.length){
        const top = stack[stack.length-1];
        if (top.phase === "res" && !top.rPr) top.rPr = kids(r, "rPr")[0] || null;
      }
    }
  }
}
/* template sections: 0 = Surat Tugas, 1 = SPD, 2 = Lampiran SPPD + dokumen biaya, 3 = Lampiran ST.
   Section 2 is split at the KUITANSI block into "sppd" (hal. 3–5) and "biaya" (hal. 6–9). */
const PART_OF_SECTION = [["st"], ["spd"], ["sppd", "biaya"], ["lamp"]];
const FILE_ST = ["st", "spd", "sppd", "lamp"], FILE_BIAYA = ["biaya"];
function keepParts(doc: Document, keep: Set<string>): void {
  const body = doc.getElementsByTagNameNS(WNS, "body")[0];
  const secs: { nodes: ChildNode[]; sp: Element; body: boolean }[] = []; let cur: ChildNode[] = [];
  for (const n of [...body.childNodes]){
    if (isEl(n) && n.namespaceURI === WNS && n.localName === "sectPr"){ secs.push({ nodes: cur, sp: n, body: true }); cur = []; continue; }
    cur.push(n);
    const sp = isEl(n) && n.localName === "p" && kids(n, "pPr")[0] ? kids(kids(n, "pPr")[0], "sectPr")[0] : undefined;
    if (sp){ secs.push({ nodes: cur, sp, body: false }); cur = []; }
  }
  if (secs.length !== PART_OF_SECTION.length) return;      // unknown template layout → keep all
  const kept = secs.map((s, i) => PART_OF_SECTION[i].some(p => keep.has(p)));
  if (!kept.some(Boolean)) return;
  // partial keep inside the SPPD/biaya section
  const ks = secs[2];
  if (kept[2] && !(keep.has("sppd") && keep.has("biaya"))){
    const cut = ks.nodes.findIndex(n => (n.textContent || "").includes("KUITANSI"));
    if (cut > 0){
      const holder = ks.body ? null : ks.nodes[ks.nodes.length - 1];   // paragraph carrying the section break stays
      const drop = keep.has("sppd") ? ks.nodes.slice(cut) : ks.nodes.slice(0, cut);
      for (const n of drop) if (n !== holder && n.parentNode) n.parentNode.removeChild(n);
    }
  }
  const lastKept = kept.lastIndexOf(true);
  secs.forEach((s, i) => { if (!kept[i]) for (const n of s.nodes) if (n.parentNode) n.parentNode.removeChild(n); });
  const last = secs[secs.length - 1];
  if (!kept[secs.length - 1]){
    const sp = secs[lastKept].sp;
    sp.parentNode!.removeChild(sp);
    body.replaceChild(sp, last.sp);
  }
}
function fitTransport(doc: Document, n: number): void {
  const it = [...doc.getElementsByTagNameNS(WNS, "instrText")].find(x => /MERGEFIELD\s+"?KetTransport_1\b/.test(x.textContent));
  if (!it) return;
  const tc = upTo(it, "tc"), tr = tc?.parentNode;
  if (!tc || !isEl(tr) || tr.localName !== "tr") return;
  const K = kids(tc, "p").length;
  if (K < 2) return;
  const cells = kids(tr, "tc"), N = Math.max(1, n);   // hanya baris transport yang terisi — tanpa deretan "Rp." kosong
  const strip = (p: Element): Element => { for (const c of [...p.childNodes]) if (!(isEl(c) && c.namespaceURI === WNS && c.localName === "pPr")) p.removeChild(c);
    const pp = kids(p, "pPr")[0]; if (pp) for (const x of kids(pp, "numPr")) pp.removeChild(x); return p; };
  const out: Element[] = [];
  for (let j = 0; j < N; j++){
    const nt = tr.cloneNode(false) as Element;
    for (const ch of [...tr.childNodes]) if (!(isEl(ch) && ch.namespaceURI === WNS && ch.localName === "tc")) nt.appendChild(ch.cloneNode(true));
    for (const trPr of kids(nt, "trPr")) for (const h of kids(trPr, "trHeight")) trPr.removeChild(h);
    for (const c of cells){
      const ps = kids(c, "p"), nc = c.cloneNode(false) as Element;
      for (const ch of [...c.childNodes]) if (isEl(ch) && ch.namespaceURI === WNS && ch.localName === "tcPr") nc.appendChild(ch.cloneNode(true));
      let pa: Element;
      if (ps.length === K){
        pa = ps[Math.min(j, K - 1)].cloneNode(true) as Element;
        if (c === tc) for (const x of [...pa.getElementsByTagNameNS(WNS, "t")]) if (x.textContent.trim() === ".") x.textContent = "";   // titik nyasar di template (baris 8)
        if (j >= K){
          for (const x of pa.getElementsByTagNameNS(WNS, "instrText")) x.textContent = x.textContent.replace(/(KetTransport_|Nilai)\d+/, "$1" + (j + 1));
          for (const x of pa.getElementsByTagNameNS(WNS, "t")) if (!/^\s*Rp\.?\s*$/.test(x.textContent)) x.textContent = "";
        }
      } else pa = j === 0 ? ps[0].cloneNode(true) as Element : strip(ps[0].cloneNode(true) as Element);
      nc.appendChild(pa); nt.appendChild(nc);
    }
    out.push(nt);
  }
  for (const r of out) tr.parentNode!.insertBefore(r, tr);
  tr.parentNode!.removeChild(tr);
}
/* Rincian Biaya: kolom "Keterangan" (selalu kosong) dibuang; lebarnya diberikan ke kolom "Rp." (supaya "Rp." tidak patah ke bawah)
   dan kolom nilai di sebelahnya. Tabel tanpa Keterangan (kuitansi): kolom "Rp." dilebarkan dari kolom nilai. Sel "Rp." diberi noWrap. */
const TCPR_ORDER = ["cnfStyle", "tcW", "gridSpan", "hMerge", "vMerge", "tcBorders", "shd", "noWrap", "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark"];
function prPut(pr: Element, el: Element): void {
  const i = TCPR_ORDER.indexOf(el.localName), nx = [...pr.childNodes].find(n => isEl(n) && TCPR_ORDER.indexOf(n.localName) > i) || null;
  pr.insertBefore(el, nx);
}
function dropKet(doc: Document): void {
  const body = doc.getElementsByTagNameNS(WNS, "body")[0]; if (!body) return;
  const mk = (n: string): Element => doc.createElementNS(WNS, "w:" + n);
  const prOf = (tc: Element): Element => kids(tc, "tcPr")[0] || tc.insertBefore(mk("tcPr"), tc.firstChild);
  const spanOf = (tc: Element): number => +(kids(tc, "tcPr")[0] && kids(kids(tc, "tcPr")[0], "gridSpan")[0]?.getAttributeNS(WNS, "val") || 1);
  const g0 = (tr: Element): number => +(kids(kids(tr, "trPr")[0] || tr, "gridBefore")[0]?.getAttributeNS(WNS, "val") || 0);
  for (const t of kids(body, "tbl")){
    const gEl = kids(t, "tblGrid")[0], grid = gEl ? kids(gEl, "gridCol") : []; if (!grid.length) continue;
    let a = -1, b = -1, rs = -1, re = -1;
    for (const tr of kids(t, "tr")){ let gi = g0(tr);
      for (const tc of kids(tr, "tc")){ const sp = spanOf(tc), x = (tc.textContent || "").trim();
        if (a < 0 && x === "Keterangan"){ a = gi; b = gi + sp; }
        if (rs < 0 && /^Rp\.?$/.test(x)){ rs = gi; re = gi + sp; }
        gi += sp; } }
    if (rs < 0) continue;
    if (a >= 0 && (a < 1 || re > a)) a = b = -1;   // "Keterangan" bukan kolom paling kanan setelah "Rp." → biarkan
    const w = grid.map(g => +(g.getAttributeNS(WNS, "w") || 0)), RP = 820;   // kolom "Rp." ± 1,45 cm
    const rpW = (): number => w.slice(rs, re).reduce((s, x) => s + x, 0);
    if (a >= 0){ const W = w.slice(a, b).reduce((s, x) => s + x, 0), add = Math.min(W, Math.max(0, RP - rpW()));
      w[re - 1] += add; w[re < a ? re : re - 1] += W - add; }
    if (rpW() < RP && re < w.length && (a < 0 || re < a)){   // tanpa kolom Keterangan (mis. kuitansi): ambil dari kolom nilai di kanannya
      const d = Math.min(RP - rpW(), Math.max(0, w[re] - 1500)); w[re - 1] += d; w[re] -= d; }
    const keep = (c: number): boolean => a < 0 || c < a || c >= b;
    for (const tr of kids(t, "tr")){ let gi = g0(tr), prev: Element | null = null;
      for (const tc of kids(tr, "tc")){
        const sp = spanOf(tc), cols = Array.from({ length: sp }, (_, k) => gi + k).filter(keep); gi += sp;
        const pr = prOf(tc);
        if (!cols.length){
          const rb = kids(kids(pr, "tcBorders")[0] || pr, "right")[0];   // garis kanan tabel pindah ke sel sebelumnya
          if (rb && prev){ const pp = prOf(prev), bo = kids(pp, "tcBorders")[0] || (() => { const e = mk("tcBorders"); prPut(pp, e); return e; })();
            for (const x of [...kids(bo, "right"), ...kids(bo, "end")]) bo.removeChild(x);
            const nx = [...bo.childNodes].find(n => isEl(n) && ["insideH", "insideV", "tl2br", "tr2bl"].includes(n.localName)) || null; bo.insertBefore(rb.cloneNode(true), nx); }
          tr.removeChild(tc); continue;
        }
        let gs = kids(pr, "gridSpan")[0];
        if (cols.length > 1){ if (!gs){ gs = mk("gridSpan"); prPut(pr, gs); } gs.setAttributeNS(WNS, "w:val", String(cols.length)); } else if (gs) pr.removeChild(gs);
        const cw = kids(pr, "tcW")[0]; if (cw && (cw.getAttributeNS(WNS, "type") || "dxa") === "dxa") cw.setAttributeNS(WNS, "w:w", String(cols.reduce((s, c) => s + w[c], 0)));
        if (/^Rp\.?$/.test((tc.textContent || "").trim()) && !kids(pr, "noWrap").length) prPut(pr, mk("noWrap"));
        prev = tc;
      }
    }
    grid.forEach((g, i) => { if (keep(i)) g.setAttributeNS(WNS, "w:w", String(w[i])); else gEl!.removeChild(g); });
  }
}
/* template terpisah: Surat Tugas (ST, SPD, Lampiran SPPD, Lampiran ST) dan Rincian Biaya (kuitansi, rincian, pernyataan).
   Template lama (satu file berisi semuanya, tanpa .kind) tetap dipakai untuk keduanya sampai diganti. */
const tplB64 = (kind = "st"): string => kind === "rb" ? (templateRB ? templateRB.b64 : template && !template.kind ? template.b64 : TEMPLATE_RB_DEFAULT) : (template ? template.b64 : TEMPLATE_DEFAULT);
const ALL_PARTS = ["st", "spd", "sppd", "biaya", "lamp"];
async function buildDocx(rec: StRecord, parts: string[]): Promise<Blob> {
  const F = compute(rec);
  const keep = new Set(parts || ALL_PARTS);
  if (isPelatihan(rec)){ keep.delete("spd"); keep.delete("sppd"); }   // pelatihan: hanya Surat Tugas (+ Lampiran ST)
  if (!F._lampN) keep.delete("lamp");
  if (!keep.size) keep.add("st");
  const kind = [...keep].every(p => FILE_BIAYA.includes(p)) ? "rb" : "st";
  const zip = await JSZip.loadAsync(tplB64(kind), { base64: true });
  const hdr = await a4Hdr(zip);
  let nTr = 0; for (let i = 1; i <= MAXTR; i++) if (F["KetTransport_" + i] || F["Nilai" + i]) nTr = i;
  for (const p of Object.keys(zip.files)){
    if (!/^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(p)) continue;
    const x = await zip.file(p)!.async("string");
    if (!x.includes("MERGEFIELD") && p !== "word/document.xml") continue;
    const doc = new DOMParser().parseFromString(x, "application/xml");
    if (p === "word/document.xml"){ a4Fit(doc, hdr); growLampiran(doc, F._lampN); fitSppd(doc, F._kam, F.TEMPAT_BERANGKAT || "Kampung Semu"); fillSppdDates(doc, F.TGL_PERGI, F.TGL_PULANG); normSppd(doc); fillHotel(doc, F); fillRiil(doc, F); keepParts(doc, keep); if (keep.has("biaya")){ fitTransport(doc, nTr); dropKet(doc); } a4Fit(doc, hdr); }
    fillDoc(doc, F);
    zip.file(p, xmlOut(doc));
  }
  const sp = "word/settings.xml";
  if (zip.file(sp)){ let s = await zip.file(sp)!.async("string"); s = s.replace(/<w:mailMerge>[\s\S]*?<\/w:mailMerge>/, ""); zip.file(sp, s); }
  const rp = "word/_rels/settings.xml.rels";
  if (zip.file(rp)){ let s = await zip.file(rp)!.async("string"); s = s.replace(/<Relationship [^>]*mailMergeSource[^>]*\/>/g, ""); zip.file(rp, s); }
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", compression: "DEFLATE" });
}
async function buildMerged(recs: StRecord[], parts: string[], onProgress?: (n: number) => void): Promise<Blob> {
  const docs: Blob[] = [];
  for (let i = 0; i < recs.length; i++){ docs.push(await buildDocx(recs[i], parts)); onProgress && onProgress(i + 1); }
  const base = await JSZip.loadAsync(docs[0]);
  const docOf = async (z: JSZipT) => new DOMParser().parseFromString(await z.file("word/document.xml")!.async("string"), "application/xml");
  const bdoc = await docOf(base), bbody = bdoc.getElementsByTagNameNS(WNS, "body")[0];
  let lastSect = kids(bbody, "sectPr").pop()!;
  // penomoran daftar (mis. "Mengingat 1–8") harus mulai ulang di setiap surat → tiap salinan dapat w:num sendiri
  const numPath = "word/numbering.xml", ndoc = base.file(numPath) ? new DOMParser().parseFromString(await base.file(numPath)!.async("string"), "application/xml") : null;
  const nroot = ndoc && ndoc.documentElement;
  let maxNum = 0; const absOf: Record<string, string> = {}, startOf: Record<string, Record<string, string>> = {};
  if (nroot){
    for (const n of kids(nroot, "num")){ const id = Number(n.getAttributeNS(WNS, "numId")); maxNum = Math.max(maxNum, id); const a = kids(n, "abstractNumId")[0]; if (a) absOf[id] = a.getAttributeNS(WNS, "val") ?? ""; }
    for (const a of kids(nroot, "abstractNum")){ const aid = a.getAttributeNS(WNS, "abstractNumId") ?? ""; startOf[aid] = {}; for (const l of kids(a, "lvl")){ const st = kids(l, "start")[0]; startOf[aid][l.getAttributeNS(WNS, "ilvl") ?? ""] = st ? st.getAttributeNS(WNS, "val") ?? "1" : "1"; } }
  }
  const cleanup = nroot && kids(nroot, "numIdMacAtCleanup")[0];
  function renumber(body: Element): void {
    if (!nroot || !ndoc) return;
    const map: Record<string, string> = {};
    for (const el of [...body.getElementsByTagNameNS(WNS, "numId")]){
      const old = el.getAttributeNS(WNS, "val") ?? ""; if (!(old in absOf)) continue;
      if (!map[old]){
        map[old] = String(++maxNum);
        const num = ndoc.createElementNS(WNS, "w:num"); num.setAttributeNS(WNS, "w:numId", map[old]);
        const an = ndoc.createElementNS(WNS, "w:abstractNumId"); an.setAttributeNS(WNS, "w:val", absOf[old]); num.appendChild(an);
        for (const [lv, st] of Object.entries(startOf[absOf[old]] || { 0: "1" })){
          const o = ndoc.createElementNS(WNS, "w:lvlOverride"); o.setAttributeNS(WNS, "w:ilvl", lv);
          const so = ndoc.createElementNS(WNS, "w:startOverride"); so.setAttributeNS(WNS, "w:val", st); o.appendChild(so); num.appendChild(o);
        }
        cleanup ? nroot.insertBefore(num, cleanup) : nroot.appendChild(num);
      }
      el.setAttributeNS(WNS, "w:val", map[old]);
    }
  }
  for (let i = 1; i < docs.length; i++){
    const d = await docOf(await JSZip.loadAsync(docs[i])), body = d.getElementsByTagNameNS(WNS, "body")[0];
    renumber(body);
    const p = bdoc.createElementNS(WNS, "w:p"), pPr = bdoc.createElementNS(WNS, "w:pPr");
    pPr.appendChild(lastSect.cloneNode(true)); p.appendChild(pPr); bbody.insertBefore(p, lastSect);
    for (const n of [...body.childNodes]){ if (isEl(n) && n.localName === "sectPr") continue; bbody.insertBefore(bdoc.importNode(n, true), lastSect); }
    const ns = kids(body, "sectPr")[0]; if (ns){ const imp = bdoc.importNode(ns, true); bbody.replaceChild(imp, lastSect); lastSect = imp; }
  }
  base.file("word/document.xml", xmlOut(bdoc));
  if (ndoc) base.file(numPath, xmlOut(ndoc));
  return base.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", compression: "DEFLATE" });
}
const fileName = (rec: StRecord, prefix = "ST"): string => { const F = compute(rec);
  return (prefix + " " + F.NOMOR_ST.replace(/\//g, "-") + " " + (F.NAMA_PELAKSANA_SPD || "")).replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 120) + ".docx"; };
function download(blob: Blob, name: string): void {
  if (!rbGate(curView, "export")) return; const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
const pause = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
/* one surat → 2 files: Surat Tugas (hal. 1–5, 10) and Rincian Biaya (hal. 6–9) */
async function downloadRec(rec: StRecord, which = "st"): Promise<void> {
  try{
    if (which === "biaya"){
      if (rec._noBiaya) return toast("Rincian biaya surat ini belum dibuat — buka lewat Edit → Rincian Biaya, lalu Simpan.");
      const per = biayaRecs(rec);
      const blob = per.length > 1 ? await buildMerged(per, FILE_BIAYA) : await buildDocx(per[0], FILE_BIAYA);
      const nm = per.length > 1 ? fileName(rec, "Rincian Biaya").replace(/\.docx$/, ` (${per.length} orang).docx`) : fileName(per[0], "Rincian Biaya");
      download(blob, nm); toast(per.length > 1 ? `Rincian Biaya ${per.length} orang diunduh dalam satu file.` : "Rincian Biaya diunduh: " + nm);
    } else { download(await buildDocx(rec, FILE_ST), fileName(rec, "ST")); toast("Surat Tugas diunduh: " + fileName(rec, "ST")); }
  }catch(e){ console.error(e); toast("Gagal membuat dokumen: " + (e as Error).message); }
}

/* ================= print dialog ================= */
let printRecs: StRecord[] = [];
function openPrint(recs: StRecord[], stOnly = false): void {
  if (!recs.length) return toast("Pilih surat terlebih dahulu.");
  printRecs = recs; $("#pCount").textContent = String(recs.length);
  const nb = recs.filter(r => r._noBiaya).length;
  $('#dPrint [data-part="biaya"]').checked = !stOnly && !nb;
  $("#pNote").textContent = nb ? `${nb} surat belum punya rincian biaya (dibuat lewat Surat Tugas Kolektif) — File 2 tidak dicentang. Isi rinciannya lewat Daftar Surat Tugas → Edit → Rincian Biaya.` : "";
  $<HTMLDialogElement>("#dPrint").showModal();
}
const chosen = (group: string[]): string[] => $$("#dPrint [data-part]").map(c => c.checked ? c.dataset.part ?? "" : "").filter(p => p && group.includes(p));
$("#pCancel").onclick = () => $<HTMLDialogElement>("#dPrint").close();
const rangeName = () => { const nos = printRecs.map(r => r.NO); return `${nos[0]}${nos.length > 1 ? "-" + nos[nos.length-1] : ""} (${nos.length} surat)`; };
$$("#dPrint [data-go]").forEach(btn => btn.onclick = async () => {
  const go = btn.dataset.go;
  const jobs: [string, string[]][] = [];
  if (go !== "biaya"){ const p = chosen(FILE_ST); if (p.length) jobs.push(["Cetak Surat Tugas", p]); else if (go === "st") return toast("Centang minimal satu bagian File 1."); }
  if (go !== "st"){ const p = chosen(FILE_BIAYA); if (p.length) jobs.push(["Cetak Rincian Biaya", p]); else if (go === "biaya") return toast("Centang bagian File 2."); }
  if (!jobs.length) return toast("Centang minimal satu bagian.");
  const btns = $$<HTMLButtonElement>("#dPrint .df button"); btns.forEach(b => b.disabled = true); const label = btn.textContent;
  try{
    for (const [name, parts] of jobs){
      const list = name.includes("Rincian") ? expandBiaya(printRecs) : printRecs;
      const blob = await buildMerged(list, parts, i => btn.textContent = `${name.replace("Cetak ", "")} ${i}/${list.length}…`);
      download(blob, `${name} ${rangeName()}.docx`); await pause(400);
    }
    $<HTMLDialogElement>("#dPrint").close(); toast(jobs.length > 1 ? "2 file cetak siap — buka masing-masing di Word lalu Ctrl+P." : "File cetak siap — buka di Word lalu Ctrl+P.");
  }catch(e){ console.error(e); toast("Gagal: " + (e as Error).message); }
  btns.forEach(b => b.disabled = false); btn.textContent = label;
});
$("#pZip").onclick = async () => {
  const pS = chosen(FILE_ST), pB = chosen(FILE_BIAYA); if (!pS.length && !pB.length) return toast("Centang minimal satu bagian.");
  const btn = $("#pZip"); btn.disabled = true;
  try{
    const z = new JSZip(), fS = z.folder("Surat Tugas")!, fB = z.folder("Rincian Biaya")!;
    for (let i = 0; i < printRecs.length; i++){
      btn.textContent = `Menyiapkan ${i+1}/${printRecs.length}…`;
      if (pS.length) fS.file(fileName(printRecs[i], "ST"), await buildDocx(printRecs[i], pS));
      if (pB.length){ const per = biayaRecs(printRecs[i]); fB.file(fileName(printRecs[i], "Rincian Biaya").replace(/\.docx$/, per.length > 1 ? ` (${per.length} orang).docx` : ".docx"), per.length > 1 ? await buildMerged(per, pB) : await buildDocx(per[0], pB)); }
    }
    download(await z.generateAsync({ type: "blob" }), `Surat Tugas ${rangeName()}.zip`); $<HTMLDialogElement>("#dPrint").close();
  }catch(e){ toast("Gagal: " + (e as Error).message); }
  btn.disabled = false; btn.textContent = "Per surat (.zip)";
};

