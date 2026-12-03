/* ---------- Laporan › Daftar Hadir ----------
   Terintegrasi dengan Surat Tugas: tiap daftar hadir terkait ke satu / beberapa Surat Tugas jenis Pelatihan (recs); peserta SELALU
   = petugas surat tugas itu (disinkronkan tiap dibuka / diunduh, nama ganda digabung) — tidak bisa diketik / ditempel sendiri.
   Jabatan peserta boleh disesuaikan (disimpan per nama). Disimpan di st.lapdin.hadir. Unduhan .xlsx mengisi Template Daftar Hadir apa adanya (XML langsung lewat JSZip — gaya, logo, kop,
   area cetak & judul cetak tetap): judul/kegiatan/unit/tempat-tanggal = sel teks di atas kepala tabel (urutan dari atas),
   baris peserta = baris bernomor di bawah kepala "Nama" (dua baris contoh pertama dipakai bergantian: tanda tangan kiri / kanan,
   jumlah baris mengikuti jumlah peserta, bagian bawah ikut bergeser), penanda tangan = sel di atas sel "NIP…" (kiri: mengetahui, kanan: pembuat). */
const DH_KEY = "st.lapdin.hadir", XNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
let dhDB: DhDoc[] = LS.get<DhDoc[]>(DH_KEY, []), dhCur: string | null = null, dhT = 0;
const dhSave = (): void => { LS.set(DH_KEY, dhDB); };
const dhLater = (): void => { clearTimeout(dhT); dhT = setTimeout(dhSave, 400) as unknown as number; };
const dhGet = (id: string | null): DhDoc | undefined => id ? dhDB.find(x => x._id === id) : undefined;
const dhIsoNow = (): string => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dhTglTxt = (iso: string): string => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? fmtDate(new Date(+m[1], +m[2] - 1, +m[3])) : String(iso || ""); };
const dhTempatTgl = (d: DhDoc): string => [d.tempat.trim(), dhTglTxt(d.tgl)].filter(Boolean).join(", ");
const dhPegPenanda = (): Pegawai[] => pegawai.filter(p => !isMitra(p) && !isSystemPeg(p));
const dhEdit = (): boolean => canWrite("dhadir");
const dhNmKey = (s: string): string => acNorm(String(s || "").split(",")[0]).replace(/[^a-z]/g, "");
const dhRec = (id: string): StRecord | undefined => records.find(r => r._id === id);
const dhTglIso = (r: StRecord): string => { const d = parseTgl(r.TGL_PERGI); return d ? isoDt(d) : ""; };
/** surat tugas pelatihan yang punya petugas, terbaru dulu */
const dhStPel = (): StRecord[] => records.filter(r => r._id && isPelatihan(r) && teamOf(r).codes.length).sort((a, b) => dhTglIso(b).localeCompare(dhTglIso(a)));
/** daftar hadir baru dari surat tugas pelatihan: kegiatan, tempat & tanggal dari ST; peserta = petugas ST */
function dhFromRec(r: StRecord): DhDoc {
  const now = new Date().toISOString(), ka = dhPegPenanda().find(p => hasRole(p, ["KEPALA"])), F = computeC(r);
  const d: DhDoc = { _id: newId(), recs: [r._id!], judul: "DAFTAR HADIR PELATIHAN PETUGAS", kegiatan: String(F.MAKSUD__TUJUAN || r.kegiatan || "").trim(), unit: "BPS KABUPATEN MAYBRAT",
    tempat: String(F.TEMPAT_TUJUAN || "").trim() || "Kantor BPS Kabupaten Maybrat", tgl: dhTglIso(r) || dhIsoNow(), peserta: [], kepala: ka ? String(ka.kode) : "", pembuat: "", dibuat: now, diubah: now };
  dhSync(d); return d;
}
/** peserta = gabungan petugas semua surat tugas terkait (nama ganda sekali); jabatan yang sudah disesuaikan dipertahankan */
function dhSync(d: { recs?: string[]; peserta: DhPeserta[] }): void {
  if (!d.recs) return;
  d.recs = d.recs.filter(id => !!dhRec(id));
  const lama = new Map(d.peserta.map(p => [dhNmKey(p.n), p.j])), seen = new Set<string>(), out: DhPeserta[] = [];
  for (const id of d.recs) for (const t of lapTimFromRec(dhRec(id)!)){ const k = dhNmKey(t.nama) || t.peg; if (seen.has(k)) continue; seen.add(k); out.push({ n: t.nama, j: lama.get(k) ?? t.jabatan }); }
  d.peserta = out;
}
/** buka daftar hadir surat tugas ini (buat baru bila belum ada) — dari menu Daftar Hadir atau Daftar Surat Tugas */
function dhOpenFor(r: StRecord): void {
  if (!isPelatihan(r)){ toast("Daftar hadir hanya untuk Surat Tugas jenis Pelatihan.", "warn"); return; }
  let d = dhDB.find(x => x.recs?.includes(r._id!));
  if (!d){ if (!rbGate("dhadir", "create")) return; d = dhFromRec(r); dhDB.push(d); dhSave(); toast(`Daftar hadir dibuat dari ${computeC(r).NOMOR_ST} — ${d.peserta.length} peserta.`, "ok"); }
  dhOpen(d._id);
}

/* ---------- tampilan ---------- */
function renderDh(): void { renderDhSel(); renderDhEd(); renderDhList(); }
function renderDhSel(): void { renderStPick("dh"); }
/** daftar (menu Laporan › Daftar › tab Daftar Hadir) */
function renderDhList(): void {
  const list = dhDB.filter(ldThOk).sort((a, b) => b.diubah.localeCompare(a.diubah));
  const html = list.map(d => `<tr data-dhid="${esc(d._id)}" class="${d._id === dhCur ? "on" : ""}"><td><div class="lt-title" data-dha="open">${esc(d.judul || "Daftar Hadir")}</div><div class="lsub">${esc(d.kegiatan)}${d.recs?.length ? " · " + esc(d.recs.map(id => dhRec(id) ? computeC(dhRec(id)!).NOMOR_ST : "").filter(Boolean).join(", ")) : ""}</div></td>
      <td class="hide-sm" style="font-size:12.5px">${esc(dhTempatTgl(d))}</td><td class="num">${d.peserta.length}</td>
      <td class="acts"><button class="btn sm pri" data-dha="xlsx" title="Unduh daftar hadir (.xlsx, format template)">.xlsx</button><button class="ib" data-dha="open" title="Edit">${fi("edit")}</button>${canDo("dhadir", "edit") ? `<button class="ib del" data-dha="del" title="Hapus daftar hadir">${fi("trash")}</button>` : ""}</td></tr>`).join("")
    || `<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Belum ada daftar hadir — buat lewat menu Laporan › Daftar Hadir.</td></tr>`;
  $$(".dh-list tbody").forEach(tb => { tb.innerHTML = html; });
  $$(".dh-info").forEach(el => { el.textContent = dhDB.length ? `${dhDB.length} daftar hadir` : ""; }); $("#cDhD").textContent = String(dhDB.length);
}
function renderDhEd(): void {
  const d = dhGet(dhCur), ed = $("#dhEd"); if (!d){ ed.hidden = true; ed.innerHTML = ""; return; }
  ed.hidden = false; const can = dhEdit(), dis = can ? "" : "disabled";
  const f = (k: "judul" | "kegiatan" | "unit" | "tempat", lab: string, cls: string, ph = "") => `<div class="${cls}"><label>${lab}</label><input data-dhf="${k}" value="${esc(d[k])}" placeholder="${esc(ph)}" ${dis}></div>`;
  const pegOpt = (cur: string, kosong: string) => `<option value="">${kosong}</option>` + dhPegPenanda().map(p => `<option value="${esc(p.kode)}" ${String(p.kode) === cur ? "selected" : ""}>${esc(p.nama)}</option>`).join("");
  dhSync(d); const recs = (d.recs || []).map(dhRec).filter((r): r is StRecord => !!r), lain = dhStPel().filter(r => !d.recs?.includes(r._id!));
  ed.innerHTML = `<div class="ltool"><h2 style="margin:0">${esc(d.judul || "Daftar Hadir")}</h2><span class="spacer"></span>
      ${can ? `<button class="btn" type="button" data-dhe="save" title="Simpan perubahan ke server">${fi("disk")} Simpan</button>` : ""}
      <button class="btn pri" type="button" data-dhe="xlsx" title="Unduh daftar hadir (.xlsx, format Template Daftar Hadir)">Unduh (.xlsx)</button>
      ${can ? `<button class="btn del" type="button" data-dhe="del">Hapus</button>` : ""}</div>
    <div class="grid">
      ${f("judul", "Judul", "c12", "DAFTAR HADIR PELATIHAN PETUGAS")}
      ${f("kegiatan", "Kegiatan", "c12", "SURVEI ANGKATAN KERJA NASIONAL (SAKERNAS) FEBRUARI 2026")}
      ${f("unit", "Satuan kerja", "c4", "BPS KABUPATEN MAYBRAT")}
      ${f("tempat", "Tempat", "c5", "Kantor BPS Kabupaten Maybrat")}
      <div class="c3"><label>Tanggal</label><input type="date" data-dhf="tgl" value="${esc(d.tgl)}" ${dis}></div>
    </div>
    <h3 class="dh-h">Surat Tugas pelatihan <span class="tag">${recs.length}</span></h3>
    <div class="dh-recs">${recs.map(r => `<span class="dh-rec" data-dhr="${esc(r._id)}"><button type="button" class="lnk" data-dhe="st-open" title="Buka surat tugas">${esc(computeC(r).NOMOR_ST)}</button><span class="muted">${esc(String(computeC(r).MAKSUD__TUJUAN || "").slice(0, 60))} · ${teamOf(r).codes.length} orang</span>${can && recs.length > 1 ? `<button type="button" class="ib del" data-dhe="st-del" title="Lepas surat tugas ini (petugasnya keluar dari daftar)">×</button>` : ""}</span>`).join("")
      || `<span class="muted">${d.recs ? "Surat tugas terkait sudah dihapus — tambahkan surat tugas pelatihan." : "Daftar hadir lama tanpa surat tugas — tambahkan surat tugas pelatihan; peserta lalu mengikuti surat tugas."}</span>`}</div>
    ${can && lain.length ? `<div class="dh-add"><div class="dh-st"><select id="dhSt" aria-label="Tambah Surat Tugas pelatihan"><option value="">Tambah Surat Tugas pelatihan lain (gelombang / kelas lain)…</option>${lain.map(r => `<option value="${esc(r._id)}">${esc(lapStLbl(r))}</option>`).join("")}</select><button class="btn" type="button" data-dhe="st">Tambahkan</button></div></div>` : ""}
    <h3 class="dh-h">Peserta <span class="tag">${d.peserta.length}</span></h3>
    <div class="muted" style="font-size:12.5px;margin:-4px 0 8px">Peserta = petugas pada surat tugas di atas (ikut berubah bila surat tugas diubah). Jabatan boleh disesuaikan.</div>
    <div class="tblwrap"><table class="ltbl dh-tbl"><thead><tr><th style="width:46px">No.</th><th>Nama</th><th>Jabatan / Unit Kerja</th></tr></thead><tbody>
      ${d.peserta.map((p, i) => `<tr data-dhi="${i}"><td class="muted">${i + 1}</td><td>${esc(p.n)}</td><td><input data-dhp="j" value="${esc(p.j)}" placeholder="Innas / Inda / Mitra Statistik…" ${dis}></td></tr>`).join("")
        || `<tr><td colspan="3" class="muted" style="text-align:center;padding:18px">Belum ada peserta — surat tugas pelatihan terkait belum punya petugas.</td></tr>`}
    </tbody></table></div>
    <h3 class="dh-h">Penanda tangan</h3>
    <div class="grid">
      <div class="c6"><label>Mengetahui (Kepala)</label><select data-dhf="kepala" ${dis}>${pegOpt(d.kepala, "— sesuai template —")}</select></div>
      <div class="c6"><label>Pembuat daftar</label><select data-dhf="pembuat" ${dis}>${pegOpt(d.pembuat, "— kosong (diisi tangan) —")}</select></div>
    </div>`;
  lapAcPasang(ed, LAP_AC.dh);
}

/* ---------- isi Template Daftar Hadir (.xlsx) ---------- */
const dhTplB64 = (): string => xtplDB.dhadir?.b64 || DHADIR_TPL;
const dhCol = (ref: string): string => (/^[A-Z]+/.exec(ref) || [""])[0];
const dhRow = (ref: string): number => +((/\d+$/.exec(ref) || ["0"])[0]);
/** geser nomor baris di rujukan A1 / $A$1 / rentang yang barisnya > dari */
const dhShift = (s: string, dari: number, d: number): string => d ? s.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)/g, (m, a, c, b, r) => +r > dari ? `${a}${c}${b}${+r + d}` : m) : s;
async function dhXlsx(d: DhDoc): Promise<Blob> {
  const zip = await JSZip.loadAsync(dhTplB64(), { base64: true }), P = new DOMParser();
  const rd = async (p: string): Promise<Document | null> => { const f = zip.file(p); return f ? P.parseFromString(await f.async("string"), "application/xml") : null; };
  const wb = (await rd("xl/workbook.xml"))!, wbRels = (await rd("xl/_rels/workbook.xml.rels"))!;
  const sh0 = wb.getElementsByTagNameNS(XNS, "sheet")[0], rid = sh0.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  const rel = [...wbRels.getElementsByTagName("Relationship")].find(r => r.getAttribute("Id") === rid)!;
  const shPath = "xl/" + rel.getAttribute("Target")!.replace(/^\/?xl\//, ""), sh = (await rd(shPath))!;
  const ssDoc = await rd("xl/sharedStrings.xml"), ss = ssDoc ? [...ssDoc.getElementsByTagNameNS(XNS, "si")].map(si => [...si.getElementsByTagNameNS(XNS, "t")].map(t => t.textContent).join("")) : [];
  const kid = (e: Element, n: string): Element | undefined => [...e.children].find(c => c.localName === n);
  const txt = (c: Element): string => { const t = c.getAttribute("t"), v = kid(c, "v")?.textContent ?? ""; return t === "s" ? ss[+v] ?? "" : t === "inlineStr" ? [...c.getElementsByTagNameNS(XNS, "t")].map(x => x.textContent).join("") : v; };
  const bersih = (c: Element): void => { for (const x of [...c.children]) if (["v", "f", "is"].includes(x.localName)) c.removeChild(x); c.removeAttribute("t"); };
  const setStr = (c: Element | undefined, s: string): void => { if (!c) return; bersih(c); if (!s) return; c.setAttribute("t", "inlineStr");
    const is = sh.createElementNS(XNS, "is"), t = sh.createElementNS(XNS, "t"); t.setAttribute("xml:space", "preserve"); t.textContent = s; is.appendChild(t); c.appendChild(is); };
  const setNum = (c: Element | undefined, n: number): void => { if (!c) return; bersih(c); const v = sh.createElementNS(XNS, "v"); v.textContent = String(n); c.appendChild(v); };
  const sd = sh.getElementsByTagNameNS(XNS, "sheetData")[0], rows = (): Element[] => [...sd.children].filter(r => r.localName === "row");
  const rn = (r: Element): number => +(r.getAttribute("r") || 0);
  const cellAt = (row: Element | undefined, col: string): Element | undefined => row ? [...row.children].find(c => c.localName === "c" && dhCol(c.getAttribute("r") || "") === col) : undefined;
  const rowAt = (n: number): Element | undefined => rows().find(r => rn(r) === n);
  /* kepala tabel: baris yang punya sel "Nama" */
  let hdr = 0, cN = "", cJ = "", cNo = "A";
  for (const r of rows()){
    for (const c of [...r.children]) if (!hdr && /^nama( lengkap)?$/i.test(txt(c).trim())){ hdr = rn(r); cN = dhCol(c.getAttribute("r") || ""); }
    if (hdr){ for (const c of [...r.children]){ const s = txt(c).trim(), col = dhCol(c.getAttribute("r") || ""); if (/jabatan|unit kerja/i.test(s)) cJ = col; if (/^no\.?$/i.test(s)) cNo = col; } break; }
  }
  if (!hdr) throw new Error('template tidak punya kolom "Nama"');
  /* baris peserta: mulai dari baris bernomor 1 di bawah kepala tabel, terus selama kolom No berisi angka / rumus */
  const isNo = (r: Element | undefined): boolean => { const c = cellAt(r, cNo); return !!c && (!!kid(c, "f") || +txt(c) > 0); };
  const r0 = rows().map(rn).find(n => n > hdr && txt(cellAt(rowAt(n), cNo) || sh.createElementNS(XNS, "c")).trim() === "1") || 0;
  if (!r0) throw new Error("template tidak punya baris peserta bernomor 1");
  let r1 = r0; while (isNo(rowAt(r1 + 1))) r1++;
  const M = r1 - r0 + 1, N = Math.max(1, d.peserta.length), dl = N - M;
  /* teks di atas kepala tabel: judul, kegiatan, unit, … tempat & tanggal (terakhir) */
  const atas = rows().filter(r => rn(r) < hdr).flatMap(r => [...r.children].filter(c => c.localName === "c" && txt(c).trim()));
  const isi = [d.judul, d.kegiatan, d.unit]; atas.slice(0, Math.min(3, atas.length - 1)).forEach((c, i) => { if (isi[i].trim()) setStr(c, isi[i].trim()); });
  if (atas.length >= 2) setStr(atas[atas.length - 1], dhTempatTgl(d));
  /* penanda tangan di bawah tabel: sel "NIP…" (kiri = mengetahui, kanan = pembuat), nama tepat di atasnya */
  const colKey = (c: Element): string => dhCol(c.getAttribute("r")!).padStart(3, " ");
  const nips = rows().filter(r => rn(r) > r1).flatMap(r => [...r.children].filter(c => /^NIP\b/i.test(txt(c).trim()))).sort((a, b) => colKey(a).localeCompare(colKey(b)));
  const ttd = (nipC: Element | undefined, kode: string, kosong: boolean): void => {
    if (!nipC) return; const ref = nipC.getAttribute("r")!, nmC = cellAt(rowAt(dhRow(ref) - 1), dhCol(ref)), p = kode ? pegMap()[kode] : undefined;
    if (p){ setStr(nmC, p.nama); setStr(nipC, "NIP. " + String(p.nip || "").replace(/\s+/g, "")); } else if (kosong){ setStr(nmC, "(...........................................)"); setStr(nipC, "NIP. "); }
  };
  ttd(nips[0], d.kepala, false); ttd(nips[1], d.pembuat, true);
  /* baris contoh (ganjil / genap) + kolom nomor tanda tangannya (sel berumus =No baris itu), lalu buang semua baris peserta template */
  const proto = [rowAt(r0)!, rowAt(Math.min(r0 + 1, r1))!].map(r => r.cloneNode(true) as Element);
  const ttdCols = proto.map(pr => [...pr.children].filter(c => { const f = kid(c, "f"), col = dhCol(c.getAttribute("r") || "");
    return !!f && col !== cNo && new RegExp(`^\\$?${cNo}\\$?${pr.getAttribute("r")}$`).test((f.textContent || "").trim()); }).map(c => dhCol(c.getAttribute("r")!)));
  for (const r of rows()) if (rn(r) >= r0 && rn(r) <= r1) sd.removeChild(r);
  for (const r of rows()) if (rn(r) > r1){ r.setAttribute("r", String(rn(r) + dl)); for (const c of [...r.children]) if (c.localName === "c") c.setAttribute("r", dhShift(c.getAttribute("r")!, r1, dl)); }
  const sesudah = rows().find(r => rn(r) > r1 + dl) || null;
  for (let i = 0; i < N; i++){
    const k = i % 2, row = proto[k].cloneNode(true) as Element, nr = r0 + i, p = d.peserta[i];
    row.setAttribute("r", String(nr)); row.removeAttribute("hidden");
    for (const c of [...row.children]){
      if (c.localName !== "c") continue; const col = dhCol(c.getAttribute("r")!); c.setAttribute("r", col + nr);
      if (kid(c, "f")) bersih(c);
      if (col === cNo || ttdCols[k].includes(col)) setNum(c, i + 1); else if (col === cN) setStr(c, p?.n || ""); else if (col === cJ) setStr(c, p?.j || "");
    }
    sd.insertBefore(row, sesudah);
  }
  /* rujukan lain ikut bergeser: gabungan sel, format bersyarat, validasi, tautan, dimensi, pemisah halaman, area cetak, gambar */
  for (const m of [...sh.getElementsByTagNameNS(XNS, "mergeCell")]){ const ref = m.getAttribute("ref") || "", [a, b = a] = ref.split(":");
    if (dhRow(a) >= r0 && dhRow(b) <= r1) m.parentNode!.removeChild(m); else m.setAttribute("ref", dhShift(ref, r1, dl)); }
  const mc = sh.getElementsByTagNameNS(XNS, "mergeCells")[0]; if (mc) mc.setAttribute("count", String(mc.children.length));
  for (const [tag, at] of [["conditionalFormatting", "sqref"], ["dataValidation", "sqref"], ["hyperlink", "ref"], ["dimension", "ref"]] as const)
    for (const e of [...sh.getElementsByTagNameNS(XNS, tag)]) if (e.getAttribute(at)) e.setAttribute(at, dhShift(e.getAttribute(at)!, r1, dl));
  for (const b of [...sh.getElementsByTagNameNS(XNS, "brk")]) if (+(b.getAttribute("id") || 0) > r1) b.setAttribute("id", String(+b.getAttribute("id")! + dl));
  for (const n of [...wb.getElementsByTagNameNS(XNS, "definedName")]) n.textContent = dhShift(n.textContent || "", r1, dl);
  const shRels = await rd(shPath.replace(/([^/]+)$/, "_rels/$1.rels"));
  for (const r of shRels ? [...shRels.getElementsByTagName("Relationship")] : []){
    if (!/\/drawing$/.test(r.getAttribute("Type") || "")) continue;
    const dp = "xl/" + (r.getAttribute("Target") || "").replace(/^(\.\.\/)+/, "").replace(/^\/?xl\//, ""), dr = await rd(dp); if (!dr) continue;
    for (const e of [...dr.getElementsByTagName("*")]) if (e.localName === "row" && /drawing/.test(e.namespaceURI || "")){ const v = +(e.textContent || 0); if (v + 1 > r1) e.textContent = String(v + dl); }
    zip.file(dp, xmlOut(dr));
  }
  /* rumus peserta sudah jadi angka → rantai hitung lama dibuang */
  if (zip.file("xl/calcChain.xml")){
    zip.remove("xl/calcChain.xml");
    for (const r of [...wbRels.getElementsByTagName("Relationship")]) if (/calcChain$/.test(r.getAttribute("Type") || "")) r.parentNode!.removeChild(r);
    const ct = (await rd("[Content_Types].xml"))!; for (const o of [...ct.getElementsByTagName("Override")]) if (/calcChain/.test(o.getAttribute("PartName") || "")) o.parentNode!.removeChild(o);
    zip.file("[Content_Types].xml", xmlOut(ct));
  }
  zip.file(shPath, xmlOut(sh)); zip.file("xl/workbook.xml", xmlOut(wb)); zip.file("xl/_rels/workbook.xml.rels", xmlOut(wbRels));
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const dhFile = (d: DhDoc): string => `Daftar Hadir ${(d.kegiatan || d.judul || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Kegiatan"} ${d.tgl}.xlsx`;
async function dhUnduh(d: DhDoc): Promise<void> {
  if (!d.peserta.length && !confirm("Belum ada peserta — unduh daftar hadir kosong (satu baris)?")) return;
  try{ download(await dhXlsx(d), dhFile(d)); }catch(err){ toast("Gagal membuat daftar hadir: " + (err as Error).message, "err"); }
}

/* ---------- aksi ---------- */
function dhOpen(id: string): void { dhCur = id; if (!$("#v-dhadir").classList.contains("on")) show("dhadir"); else renderDh(); }
$("#dhEd").addEventListener("input", e => {
  const t = tg(e) as HTMLInputElement, d = dhGet(dhCur); if (!d || !dhEdit()) return;
  const fk = t.dataset.dhf, pk = t.dataset.dhp as "j" | undefined;
  if (fk && ["judul", "kegiatan", "unit", "tempat", "tgl", "kepala", "pembuat"].includes(fk)){ (d as unknown as Record<string, string>)[fk] = t.value; if (fk === "judul") $("#dhEd .ltool h2").textContent = t.value || "Daftar Hadir"; if (["judul", "kegiatan", "tgl", "tempat"].includes(fk)) renderDhList(); }
  else if (pk){ const p = d.peserta[+(t.closest<HTMLElement>("[data-dhi]")?.dataset.dhi ?? -1)]; if (!p) return; p[pk] = t.value; }
  else return;
  d.diubah = new Date().toISOString(); dhLater();
});
function dhHapus(d: DhDoc): boolean {
  if (!confirm(`Hapus daftar hadir "${d.judul}${d.kegiatan ? " — " + d.kegiatan : ""}"?`)) return false;
  dhDB = dhDB.filter(y => y !== d); if (dhCur === d._id) dhCur = null; dhSave(); toast("Daftar hadir dihapus."); return true;
}
$("#dhEd").addEventListener("click", e => {
  const t = tg(e), d = dhGet(dhCur); if (!d) return;
  const a = t.closest<HTMLElement>("[data-dhe]")?.dataset.dhe, rid = t.closest<HTMLElement>("[data-dhr]")?.dataset.dhr || "";
  const ubah = (): void => { d.diubah = new Date().toISOString(); dhSync(d); dhSave(); renderDh(); };
  if (a === "xlsx"){ dhSync(d); dhSave(); void dhUnduh(d); return; }
  if (a === "save" && dhEdit()){ clearTimeout(dhT); d.diubah = new Date().toISOString(); dhSync(d); dhSave(); renderDhList();
    void Remote.idle().then(ok => toast(ok ? `Daftar hadir "${d.kegiatan || d.judul}" tersimpan.` : "Belum tersimpan ke server — periksa koneksi, lalu klik Simpan lagi.", ok ? "ok" : "err")); return; }
  if (a === "st-open"){ const r = dhRec(rid); if (r){ editingId = r._id!; fillForm(r); setEditFlag(); show("form"); showSub("data"); window.scrollTo(0, 0); } return; }
  if (!dhEdit()) return;
  if (a === "st"){ const r = dhRec($<HTMLSelectElement>("#dhSt").value); if (!r || !isPelatihan(r)){ toast("Pilih Surat Tugas jenis Pelatihan dulu.", "warn"); return; }
    const lain = dhDB.find(x => x !== d && x.recs?.includes(r._id!)); if (lain && !confirm(`${computeC(r).NOMOR_ST} sudah dipakai daftar hadir "${lain.kegiatan || lain.judul}". Pindahkan ke daftar hadir ini?`)) return;
    if (lain){ lain.recs = lain.recs!.filter(id => id !== r._id); dhSync(lain); }
    const n0 = d.peserta.length; d.recs = [...(d.recs || []), r._id!]; ubah(); toast(`${computeC(r).NOMOR_ST} ditambahkan — ${d.peserta.length - n0} peserta baru.`, "ok"); }
  if (a === "st-del" && d.recs && d.recs.length > 1){ d.recs = d.recs.filter(id => id !== rid); ubah(); }
  if (a === "del" && dhHapus(d)) renderDh();
});
document.addEventListener("click", e => {
  if (!tg(e).closest(".dh-list")) return;
  const t = tg(e), a = t.closest<HTMLElement>("[data-dha]")?.dataset.dha, d = dhGet(t.closest<HTMLElement>("[data-dhid]")?.dataset.dhid || null); if (!a || !d) return;
  if (a === "open") dhOpen(d._id);
  if (a === "xlsx") void dhUnduh(d);
  if (a === "del" && canDo("dhadir", "edit") && dhHapus(d)) renderDh();
});
