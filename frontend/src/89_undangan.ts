/* ---------- Laporan › Undangan ----------
   Terintegrasi dengan Surat Tugas jenis Pelatihan (sama seperti Daftar Hadir): undangan dibuat dari satu / beberapa ST Pelatihan (recs);
   petugas yang diundang SELALU = petugas ST itu (dhSync tiap dibuka / diunduh) — tidak bisa diketik / ditempel sendiri.
   Disimpan di st.lapdin.undangan. Unduhan .docx mengisi Template Undangan (database/seed/template/undangan.docx, dibersihkan dari
   gambar tanda tangan & stempel oleh scripts/bersihkan_template_kak.py):
   - isian bertanda kurung siku ([Nomor Surat], [Nama Kegiatan], [Tanggal Surat], [Nama/Jabatan/Instansi Penerima], [Hari, Tanggal],
     [Waktu], [Tempat/Media Pelaksanaan], [Jumlah/Nama Lampiran …]) diganti walau terpecah di beberapa run; isian kosong dibiarkan;
   - tabel tanda tangan (berisi "Kepala"): semua gambar dibuang, baris nama terakhir = Kepala terpilih (huruf besar);
   - petugas → tabel No / Nama / Jabatan di bawah paragraf "DAFTAR PETUGAS" (Lampiran); tanpa petugas, halaman lampiran dibuang. */
const UND_KEY = "st.lapdin.undangan";
let undDB: UndDoc[] = LS.get<UndDoc[]>(UND_KEY, []), undCur: string | null = null, undT = 0;
const undSave = (): void => { LS.set(UND_KEY, undDB); };
const undLater = (): void => { clearTimeout(undT); undT = setTimeout(undSave, 400) as unknown as number; };
const undGet = (id: string | null): UndDoc | undefined => id ? undDB.find(x => x._id === id) : undefined;
const undEdit = (): boolean => canWrite("undangan");
const undIsoD = (iso: string): Date | null => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
/** "Senin, 1 Desember 2026" · "Senin s.d. Rabu, 1 – 3 Desember 2026" */
function undHariTgl(d: UndDoc): string {
  const a = undIsoD(d.tgl1); if (!a) return ""; const b = undIsoD(d.tgl2);
  if (!b || +b === +a) return `${HARI_LAP[a.getDay()]}, ${fmtDate(a)}`;
  const [x, y] = b < a ? [b, a] : [a, b];
  return `${HARI_LAP[x.getDay()]} s.d. ${HARI_LAP[y.getDay()]}, ${fmtRange(isoDt(x), isoDt(y))}`;
}
const undLampTxt = (d: UndDoc): string => d.peserta.length ? "1 (satu) berkas" : "-";
/** undangan baru dari surat tugas pelatihan: kegiatan (tanpa awalan "Pelatihan Petugas" — sudah ada di template), tanggal pergi–pulang, tempat; petugas = petugas ST */
function undFromRec(r: StRecord): UndDoc {
  const now = new Date().toISOString(), ka = dhPegPenanda().find(p => hasRole(p, ["KEPALA"])), F = computeC(r), a = parseTgl(r.TGL_PERGI), b = parseTgl(r.TGL_PULANG);
  const keg = String(F.MAKSUD__TUJUAN || r.kegiatan || "").trim().replace(/^pelatihan\s+(petugas\s+)?/i, "");
  const d: UndDoc = { _id: newId(), recs: [r._id!], nomor: "", tglSurat: dhIsoNow(), kegiatan: keg, penerima: "Nama-nama terlampir", tgl1: a ? isoDt(a) : "", tgl2: b && a && +b !== +a ? isoDt(b) : "",
    waktu: "08.00 WIT s.d. selesai", tempat: String(F.TEMPAT_TUJUAN || "").trim() || "Kantor BPS Kabupaten Maybrat", peserta: [], kepala: ka ? String(ka.kode) : "", dibuat: now, diubah: now };
  dhSync(d); return d;
}
/** buka undangan surat tugas ini (buat baru bila belum ada) — dari menu Undangan atau Daftar Surat Tugas */
function undOpenFor(r: StRecord): void {
  if (!isPelatihan(r)){ toast("Undangan hanya untuk Surat Tugas jenis Pelatihan.", "warn"); return; }
  let d = undDB.find(x => x.recs?.includes(r._id!));
  if (!d){ if (!rbGate("undangan", "create")) return; d = undFromRec(r); undDB.push(d); undSave(); toast(`Undangan dibuat dari ${computeC(r).NOMOR_ST} — ${d.peserta.length} petugas.`, "ok"); }
  undOpen(d._id);
}

/* ---------- tampilan ---------- */
function renderUnd(): void { renderUndSel(); renderUndEd(); renderUndList(); }
function renderUndSel(): void { renderStPick("und"); }
/** daftar (menu Laporan › Daftar › tab Undangan) */
function renderUndList(): void {
  const list = undDB.filter(ldThOk).sort((a, b) => b.diubah.localeCompare(a.diubah));
  const html = list.map(d => `<tr data-undid="${esc(d._id)}" class="${d._id === undCur ? "on" : ""}"><td><div class="lt-title" data-unda="open">${esc(d.kegiatan || "(tanpa kegiatan)")}</div><div class="lsub">${esc(d.nomor || "nomor belum diisi")}${d.recs?.length ? " · ST " + esc(d.recs.map(id => dhRec(id) ? computeC(dhRec(id)!).NOMOR_ST : "").filter(Boolean).join(", ")) : ""}</div></td>
      <td class="hide-sm" style="font-size:12.5px">${esc([undHariTgl(d), d.tempat].filter(Boolean).join(" · "))}</td><td class="num">${d.peserta.length}</td>
      <td class="acts"><button class="btn sm" data-unda="prev" title="Pratinjau undangan">${fi("eye")}</button><button class="btn sm pri" data-unda="docx" title="Unduh undangan (.docx, format template)">.docx</button><button class="ib" data-unda="open" title="Edit">${fi("edit")}</button>${canDo("undangan", "edit") ? `<button class="ib del" data-unda="del" title="Hapus undangan">${fi("trash")}</button>` : ""}</td></tr>`).join("")
    || `<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Belum ada undangan — buat lewat menu Laporan › Undangan.</td></tr>`;
  $$(".und-list tbody").forEach(tb => { tb.innerHTML = html; });
  $$(".und-info").forEach(el => { el.textContent = undDB.length ? `${undDB.length} undangan` : ""; }); $("#cUndD").textContent = String(undDB.length);
}
function renderUndEd(): void {
  const d = undGet(undCur), ed = $("#undEd"); if (!d){ ed.hidden = true; ed.innerHTML = ""; return; }
  ed.hidden = false; const can = undEdit(), dis = can ? "" : "disabled";
  const f = (k: "nomor" | "kegiatan" | "penerima" | "waktu" | "tempat", lab: string, cls: string, ph = "", extra = "") => `<div class="${cls}"><label>${lab}</label><input data-unf="${k}" value="${esc(d[k])}" placeholder="${esc(ph)}" ${extra} ${dis}></div>`;
  const dt = (k: "tglSurat" | "tgl1" | "tgl2", lab: string, cls: string) => `<div class="${cls}"><label>${lab}</label><input type="date" data-unf="${k}" value="${esc(d[k])}" ${dis}></div>`;
  dhSync(d); const recs = (d.recs || []).map(dhRec).filter((r): r is StRecord => !!r), lain = dhStPel().filter(r => !d.recs?.includes(r._id!));
  ed.innerHTML = `<div class="ltool"><h2 style="margin:0">Undangan · ${esc(d.kegiatan || "(tanpa kegiatan)")}</h2><span class="spacer"></span>
      <button class="btn" type="button" data-une="prev" title="Pratinjau dokumen">${fi("eye")} Pratinjau</button>
      ${can ? `<button class="btn" type="button" data-une="save" title="Simpan perubahan ke server">${fi("disk")} Simpan</button>` : ""}
      <button class="btn pri" type="button" data-une="docx" title="Unduh undangan (.docx, format Template Undangan)">Unduh (.docx)</button>
      ${can ? `<button class="btn del" type="button" data-une="del">Hapus</button>` : ""}</div>
    <div class="grid">
      ${f("nomor", "Nomor surat", "c6", "B-…/92040/…/2026")}
      ${dt("tglSurat", "Tanggal surat", "c3")}
      <div class="c3"><label>Lampiran</label><input value="${esc(undLampTxt(d))}" disabled title="Otomatis: 1 berkas bila ada petugas, selain itu &quot;-&quot;"></div>
      ${f("kegiatan", "Nama kegiatan", "c12", "Survei Angkatan Kerja Nasional (Sakernas) Februari 2026")}
      ${f("penerima", "Kepada Yth. (nama / jabatan / instansi penerima)", "c12", "Nama-nama terlampir")}
    </div>
    <h3 class="dh-h">Pelaksanaan</h3>
    <div class="grid">
      ${dt("tgl1", "Tanggal mulai", "c3")}${dt("tgl2", "Tanggal selesai (bila lebih dari sehari)", "c3")}
      ${f("waktu", "Waktu", "c6", "08.00 WIT s.d. selesai")}
      ${f("tempat", "Tempat / media", "c12", "Kantor BPS Kabupaten Maybrat")}
      <div class="c12 muted" style="font-size:12.5px" data-unhari>${esc(undHariTgl(d) ? "Hari, tanggal: " + undHariTgl(d) : "")}</div>
    </div>
    <h3 class="dh-h">Surat Tugas pelatihan <span class="tag">${recs.length}</span></h3>
    <div class="dh-recs">${recs.map(r => `<span class="dh-rec" data-unr="${esc(r._id)}"><button type="button" class="lnk" data-une="st-open" title="Buka surat tugas">${esc(computeC(r).NOMOR_ST)}</button><span class="muted">${esc(String(computeC(r).MAKSUD__TUJUAN || "").slice(0, 60))} · ${teamOf(r).codes.length} orang</span>${can && recs.length > 1 ? `<button type="button" class="ib del" data-une="st-del" title="Lepas surat tugas ini (petugasnya keluar dari lampiran)">×</button>` : ""}</span>`).join("")
      || `<span class="muted">${d.recs ? "Surat tugas terkait sudah dihapus — tambahkan surat tugas pelatihan." : "Undangan lama tanpa surat tugas — tambahkan surat tugas pelatihan; petugas lalu mengikuti surat tugas."}</span>`}</div>
    ${can && lain.length ? `<div class="dh-add"><div class="dh-st"><select id="undSt" aria-label="Tambah Surat Tugas pelatihan"><option value="">Tambah Surat Tugas pelatihan lain (gelombang / kelas lain)…</option>${lain.map(r => `<option value="${esc(r._id)}">${esc(lapStLbl(r))}</option>`).join("")}</select><button class="btn" type="button" data-une="st">Tambahkan</button></div></div>` : ""}
    <h3 class="dh-h">Lampiran · Daftar Petugas <span class="tag">${d.peserta.length}</span></h3>
    <div class="muted" style="font-size:12.5px;margin:-4px 0 8px">Petugas = petugas pada surat tugas di atas (ikut berubah bila surat tugas diubah). Jabatan boleh disesuaikan.</div>
    <div class="tblwrap"><table class="ltbl dh-tbl"><thead><tr><th style="width:46px">No.</th><th>Nama</th><th>Jabatan / Unit Kerja</th></tr></thead><tbody>
      ${d.peserta.map((p, i) => `<tr data-uni="${i}"><td class="muted">${i + 1}</td><td>${esc(p.n)}</td><td><input data-unp="j" value="${esc(p.j)}" placeholder="Jabatan / Mitra Statistik…" ${dis}></td></tr>`).join("")
        || `<tr><td colspan="3" class="muted" style="text-align:center;padding:18px">Belum ada petugas — tanpa petugas, halaman lampiran tidak ikut dicetak.</td></tr>`}
    </tbody></table></div>
    <h3 class="dh-h">Penanda tangan</h3>
    <div class="grid"><div class="c6"><label>Kepala</label><select data-unf="kepala" ${dis}><option value="">— sesuai template —</option>${dhPegPenanda().map(p => `<option value="${esc(p.kode)}" ${String(p.kode) === d.kepala ? "selected" : ""}>${esc(p.nama)}</option>`).join("")}</select></div>
      <div class="c6 muted" style="font-size:12.5px;align-self:end">Tanda tangan &amp; stempel tidak dicetak — ditandatangani basah.</div></div>`;
  lapAcPasang(ed, LAP_AC.und);
}

/* ---------- isi Template Undangan (.docx) ---------- */
/** ganti teks dalam satu paragraf walau terpecah di beberapa w:t: cari(teks, mulai) → [awal, akhir, pengganti] | null, diulang sampai habis.
    Run yang diganti kehilangan warna & stabilo penanda isian (template menandai isian dengan huruf merah). */
function docxGanti(p: Element, cari: (s: string, dari: number) => [number, number, string] | null): void {
  const polos = (t: Element): void => { const r = t.parentNode as Element, pr = r && kids(r, "rPr")[0]; if (pr) for (const x of [...kids(pr, "color"), ...kids(pr, "highlight")]) pr.removeChild(x); };
  const ts = [...p.getElementsByTagNameNS(WNS, "t")]; if (!ts.length) return;
  let pos = 0;
  for (let guard = 0; guard < 40; guard++){
    const full = ts.map(t => t.textContent || "").join(""), m = cari(full, pos); if (!m) return;
    const [a, b, v] = m; let acc = 0, i = -1, j = -1, oa = 0, ob = 0;
    ts.forEach((t, k) => { const L = (t.textContent || "").length; if (i < 0 && a < acc + L){ i = k; oa = a - acc; } if (j < 0 && b <= acc + L){ j = k; ob = b - acc; } acc += L; });
    if (i < 0 || j < 0) return;
    const ti = ts[i].textContent || "", tj = ts[j].textContent || "";
    ts[i].textContent = ti.slice(0, oa) + v + (i === j ? ti.slice(ob) : ""); ts[i].setAttribute("xml:space", "preserve"); polos(ts[i]);
    for (let k = i + 1; k < j; k++) ts[k].textContent = "";
    if (j > i){ ts[j].textContent = tj.slice(ob); ts[j].setAttribute("xml:space", "preserve"); }
    pos = a + v.length;
  }
}
async function undDocx(d: UndDoc): Promise<Blob> {
  const zip = await JSZip.loadAsync(tplOf("undangan"), { base64: true });
  const doc = new DOMParser().parseFromString(await zip.file("word/document.xml")!.async("string"), "application/xml");
  const body = doc.getElementsByTagNameNS(WNS, "body")[0], mk = (n: string): Element => doc.createElementNS(WNS, "w:" + n);
  const ptxt = (p: Element): string => [...p.getElementsByTagNameNS(WNS, "t")].map(t => t.textContent).join("");
  /* isian [ … ] */
  const nilai = (tok: string): string | undefined => { const k = tok.toLowerCase();
    if (k.includes("nomor surat")) return d.nomor.trim(); if (k.includes("lampiran")) return undLampTxt(d); if (k.includes("kegiatan")) return d.kegiatan.trim();
    if (k.includes("tanggal surat")) return dhTglTxt(d.tglSurat); if (k.includes("penerima")) return d.penerima.trim(); if (k.includes("hari")) return undHariTgl(d);
    if (k.includes("waktu")) return d.waktu.trim(); if (k.includes("tempat")) return d.tempat.trim(); return undefined; };
  for (const p of [...doc.getElementsByTagNameNS(WNS, "p")]) docxGanti(p, (s, dari) => {
    const re = /\[[^[\]]{2,80}\]/g; re.lastIndex = dari;
    for (let m = re.exec(s); m; m = re.exec(s)){ const v = nilai(m[0]); if (v) return [m.index, m.index + m[0].length, v]; }
    return null; });
  /* tabel tanda tangan: tanpa gambar (tanda tangan & stempel); nama = Kepala terpilih */
  const ttd = [...doc.getElementsByTagNameNS(WNS, "tbl")].reverse().find(t => /kepala/i.test(t.textContent || ""));
  if (ttd){
    for (const dr of [...ttd.getElementsByTagNameNS(WNS, "drawing"), ...ttd.getElementsByTagNameNS(WNS, "pict")]){ const r = dr.parentNode as Element; if (r?.parentNode) r.parentNode.removeChild(r); }
    const ka = d.kepala ? pegMap()[d.kepala] : undefined, ps = [...ttd.getElementsByTagNameNS(WNS, "p")].filter(p => ptxt(p).trim());
    if (ka && ps.length > 1){ const ts = [...ps[ps.length - 1].getElementsByTagNameNS(WNS, "t")]; ts.forEach((t, i) => { t.textContent = i ? "" : ka.nama.toUpperCase(); }); }
  }
  /* lampiran: daftar petugas */
  const kids0 = [...body.childNodes].filter(isEl), iTtd = ttd ? kids0.indexOf(ttd) : -1;
  const iLamp = kids0.findIndex((n, i) => i > iTtd && n.localName === "p" && /^lampiran\b/i.test(ptxt(n).trim()));
  const pDaftar = iLamp < 0 ? undefined : kids0.find((n, i) => i > iLamp && n.localName === "p" && /daftar\s+petugas/i.test(ptxt(n)));
  if (iLamp >= 0 && !d.peserta.length){
    let a = iLamp; while (a - 1 > iTtd && kids0[a - 1].localName === "p" && !ptxt(kids0[a - 1]).trim() && !kids0[a - 1].getElementsByTagNameNS(WNS, "sectPr").length) a--;   // termasuk paragraf pemisah halaman
    for (const n of kids0.slice(a)) if (n.localName !== "sectPr") body.removeChild(n);
    const sp = kids(body, "sectPr")[0]; if (sp) body.insertBefore(mk("p"), sp);
  } else if (pDaftar && d.peserta.length){
    /* pemisah bagian "continuous" + pemisah halaman → satu pemisah bagian "halaman baru" (tanpa halaman kosong di pratinjau) */
    for (const n of kids0.slice(iTtd + 1, iLamp)) for (const br of [...n.getElementsByTagNameNS(WNS, "br")]) if (br.getAttributeNS(WNS, "type") === "page"){
      const r = br.parentNode as Element; r.removeChild(br); if (!kids(r, "t").length && r.parentNode) r.parentNode.removeChild(r);
      if (n.localName === "p" && !ptxt(n).trim() && !n.getElementsByTagNameNS(WNS, "sectPr").length && n.parentNode) n.parentNode.removeChild(n);
      const bsp = kids(body, "sectPr")[0]; if (bsp){ let ty = kids(bsp, "type")[0]; if (!ty){ ty = mk("type"); bsp.insertBefore(ty, bsp.firstChild); } ty.setAttributeNS(WNS, "w:val", "nextPage"); }
    }
    const r0 = kids(kids0[iLamp], "r")[0] || kids(pDaftar, "r")[0], rPr0 = r0 ? kids(r0, "rPr")[0] || null : null;   // huruf mengikuti baris "Lampiran 1"
    const W = A4_TW, cw = [700, Math.round((W - 700) * 0.52)]; cw.push(W - cw[0] - cw[1]);
    const at = (e: Element, kv: Record<string, string>): Element => { for (const [k, v] of Object.entries(kv)) e.setAttributeNS(WNS, "w:" + k, v); return e; };
    const t = mk("tbl"), pr = mk("tblPr"), brd = mk("tblBorders");
    pr.appendChild(at(mk("tblW"), { w: String(W), type: "dxa" }));
    for (const s of ["top", "left", "bottom", "right", "insideH", "insideV"]) brd.appendChild(at(mk(s), { val: "single", sz: "4", space: "0", color: "000000" }));
    pr.appendChild(brd); pr.appendChild(at(mk("tblLayout"), { type: "fixed" }));
    const mar = mk("tblCellMar"); for (const s of ["left", "right"]) mar.appendChild(at(mk(s), { w: "80", type: "dxa" })); pr.appendChild(mar);
    t.appendChild(pr); const g = mk("tblGrid"); for (const w of cw) g.appendChild(at(mk("gridCol"), { w: String(w) })); t.appendChild(g);
    const row = (vals: string[], head: boolean): Element => {
      const tr = mk("tr"), trPr = mk("trPr"); trPr.appendChild(mk("cantSplit")); if (head) trPr.appendChild(mk("tblHeader")); tr.appendChild(trPr);
      vals.forEach((v, i) => {
        const tc = mk("tc"), tcPr = mk("tcPr"); tcPr.appendChild(at(mk("tcW"), { w: String(cw[i]), type: "dxa" })); tcPr.appendChild(at(mk("vAlign"), { val: "center" })); tc.appendChild(tcPr);
        const p = mk("p"), ppr = mk("pPr"); ppr.appendChild(at(mk("spacing"), { before: "40", after: "40", line: "240", lineRule: "auto" })); ppr.appendChild(at(mk("ind"), { firstLine: "0" }));
        if (head || i === 0) ppr.appendChild(at(mk("jc"), { val: "center" })); p.appendChild(ppr);
        const r = mk("r"), rp = rPr0 ? rPr0.cloneNode(true) as Element : mk("rPr"); for (const b of [...kids(rp, "b"), ...kids(rp, "bCs")]) rp.removeChild(b); if (head) rp.insertBefore(mk("b"), rp.firstChild); r.appendChild(rp);
        const x = mk("t"); x.setAttribute("xml:space", "preserve"); x.textContent = v; r.appendChild(x); p.appendChild(r); tc.appendChild(p); tr.appendChild(tc);
      });
      return tr;
    };
    t.appendChild(row(["No.", "Nama", "Jabatan / Unit Kerja"], true));
    d.peserta.forEach((p, i) => t.appendChild(row([String(i + 1), p.n, p.j], false)));
    const sp = mk("p"); pDaftar.parentNode!.insertBefore(sp, pDaftar.nextSibling); body.insertBefore(t, sp.nextSibling);
  }
  a4Fit(doc, await a4Hdr(zip));
  zip.file("word/document.xml", xmlOut(doc));
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
const undFile = (d: UndDoc): string => `Undangan ${(d.kegiatan || "Kegiatan").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)} ${d.tglSurat}.docx`;
async function undUnduh(d: UndDoc): Promise<void> { try{ download(await undDocx(d), undFile(d)); }catch(err){ toast("Gagal membuat undangan: " + (err as Error).message, "err"); } }
const undPrev = (d: UndDoc): void => openDocPreview("Undangan · " + (d.kegiatan || "(tanpa kegiatan)"), () => undDocx(d), undFile(d));

/* ---------- aksi ---------- */
function undOpen(id: string): void { undCur = id; if (!$("#v-undangan").classList.contains("on")) show("undangan"); else renderUnd(); }
function undHapus(d: UndDoc): boolean {
  if (!confirm(`Hapus undangan "${d.kegiatan || d.nomor || "(tanpa kegiatan)"}"?`)) return false;
  undDB = undDB.filter(y => y !== d); if (undCur === d._id) undCur = null; undSave(); toast("Undangan dihapus."); return true;
}
$("#undEd").addEventListener("input", e => {
  const t = tg(e) as HTMLInputElement, d = undGet(undCur); if (!d || !undEdit()) return;
  const fk = t.dataset.unf, pk = t.dataset.unp as "j" | undefined;
  if (fk && ["nomor", "tglSurat", "kegiatan", "penerima", "tgl1", "tgl2", "waktu", "tempat", "kepala"].includes(fk)){
    (d as unknown as Record<string, string>)[fk] = t.value;
    if (fk === "kegiatan") $("#undEd .ltool h2").textContent = "Undangan · " + (t.value || "(tanpa kegiatan)");
    if (fk === "tgl1" || fk === "tgl2"){ const h = undHariTgl(d); $("#undEd [data-unhari]").textContent = h ? "Hari, tanggal: " + h : ""; }
    if (["kegiatan", "nomor", "tgl1", "tgl2", "tempat"].includes(fk)) renderUndList();
  } else if (pk){ const p = d.peserta[+(t.closest<HTMLElement>("[data-uni]")?.dataset.uni ?? -1)]; if (!p) return; p[pk] = t.value; }
  else return;
  d.diubah = new Date().toISOString(); undLater();
});
$("#undEd").addEventListener("click", e => {
  const t = tg(e), d = undGet(undCur); if (!d) return;
  const a = t.closest<HTMLElement>("[data-une]")?.dataset.une, rid = t.closest<HTMLElement>("[data-unr]")?.dataset.unr || "";
  const ubah = (): void => { d.diubah = new Date().toISOString(); dhSync(d); undSave(); renderUnd(); };
  if (a === "docx"){ dhSync(d); undSave(); void undUnduh(d); return; }
  if (a === "save" && undEdit()){ clearTimeout(undT); d.diubah = new Date().toISOString(); dhSync(d); undSave(); renderUndList();
    void Remote.idle().then(ok => toast(ok ? `Undangan "${d.kegiatan || d.nomor || "(tanpa kegiatan)"}" tersimpan.` : "Belum tersimpan ke server — periksa koneksi, lalu klik Simpan lagi.", ok ? "ok" : "err")); return; }
  if (a === "prev"){ dhSync(d); undSave(); undPrev(d); return; }
  if (a === "st-open"){ const r = dhRec(rid); if (r){ editingId = r._id!; fillForm(r); setEditFlag(); show("form"); showSub("data"); window.scrollTo(0, 0); } return; }
  if (!undEdit()) return;
  if (a === "st"){ const r = dhRec($<HTMLSelectElement>("#undSt").value); if (!r || !isPelatihan(r)){ toast("Pilih Surat Tugas jenis Pelatihan dulu.", "warn"); return; }
    const lain = undDB.find(x => x !== d && x.recs?.includes(r._id!)); if (lain && !confirm(`${computeC(r).NOMOR_ST} sudah dipakai undangan "${lain.kegiatan || lain.nomor}". Pindahkan ke undangan ini?`)) return;
    if (lain){ lain.recs = lain.recs!.filter(id => id !== r._id); dhSync(lain); }
    const n0 = d.peserta.length; d.recs = [...(d.recs || []), r._id!]; ubah(); toast(`${computeC(r).NOMOR_ST} ditambahkan — ${d.peserta.length - n0} petugas baru.`, "ok"); }
  if (a === "st-del" && d.recs && d.recs.length > 1){ d.recs = d.recs.filter(id => id !== rid); ubah(); }
  if (a === "del" && undHapus(d)) renderUnd();
});
document.addEventListener("click", e => {
  if (!tg(e).closest(".und-list")) return;
  const t = tg(e), a = t.closest<HTMLElement>("[data-unda]")?.dataset.unda, d = undGet(t.closest<HTMLElement>("[data-undid]")?.dataset.undid || null); if (!a || !d) return;
  if (a === "open") undOpen(d._id);
  if (a === "docx") void undUnduh(d);
  if (a === "prev") undPrev(d);
  if (a === "del" && canDo("undangan", "edit") && undHapus(d)) renderUnd();
});
