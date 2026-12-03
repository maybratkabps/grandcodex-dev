/* ---------- Laporan › Laporan Instruktur & Laporan Pelatihan ----------
   Keduanya dibuat dari Surat Tugas jenis Pelatihan (pemilih bersama [data-stpk="ins" | "lpel"]):
   - Laporan Instruktur (st.lapdin.instr): satu laporan per instruktur (petugas ST) → laporan_instruktur.docx (dibuat dari contoh laporan Inda
     terisi oleh scripts/buat_template_instruktur.py): penanda [ … ] diisi; Lampiran 1 biodata, 2 nilai, 3 masalah & pemecahan, 4 jadwal (baris hari +
     baris acara), 5 dokumentasi (judul hari + foto) dibangun dari baris contoh di template.
   - Laporan Pelatihan (st.lapdin.lpel): laporan penyelenggaraan → laporan_pelatihan.docx; sel nilai (kolom terakhir) tiap baris tabel
     dicari dari labelnya (NAMA UNIT KERJA, JUDUL PELATIHAN, …), lampiran A–J diisi "Terlampir" / "-". */
const INS_KEY = "st.lapdin.instr", LPEL_KEY = "st.lapdin.lpel";
let insDB: InsDoc[] = LS.get<InsDoc[]>(INS_KEY, []), insCur: string | null = null, insT = 0;
let lpelDB: LpelDoc[] = LS.get<LpelDoc[]>(LPEL_KEY, []), lpelCur: string | null = null, lpelT = 0;
const insSave = (): void => { LS.set(INS_KEY, insDB); };
const lpelSave = (): void => { LS.set(LPEL_KEY, lpelDB); };
const insGet = (id: string | null): InsDoc | undefined => id ? insDB.find(x => x._id === id) : undefined;
const lpelGet = (id: string | null): LpelDoc | undefined => id ? lpelDB.find(x => x._id === id) : undefined;
const INS_PERAN: Record<InsDoc["peran"], string> = { Intama: "Utama", Innas: "Nasional", Inda: "Daerah" };
const LPEL_LAMP: [string, string][] = [["A", "KAK Pelatihan"], ["B", "Surat Pemanggilan Peserta"], ["C", "Jadwal Pelatihan"], ["D", "Daftar Nama Peserta"], ["E", "Dokumentasi Pengajar"],
  ["F", "Hasil Rekap Evaluasi Pelatihan"], ["G", "Hasil Rekap Evaluasi Materi"], ["H", "Hasil Rekap Evaluasi Pengajar"], ["I", "Surat Tugas Pengajar"], ["J", "Dokumentasi Kegiatan Pelatihan"]];
const pelNama = (r: StRecord): string => String(computeC(r).MAKSUD__TUJUAN || r.kegiatan || "").trim().replace(/^pelatihan\s+/i, "");
const pelWaktu = (r: StRecord): string => { const a = parseTgl(r.TGL_PERGI), b = parseTgl(r.TGL_PULANG); return a ? fmtRange(isoDt(a), isoDt(b || a)) : String(r.TGL_PERGI || ""); };
const pelStLbl = (ids?: string[]): string => (ids || []).map(id => dhRec(id) ? computeC(dhRec(id)!).NOMOR_ST : "").filter(Boolean).join(", ");
const pelFile = (pre: string, s: string, tgl: string): string => `${pre} ${(s || "Pelatihan").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)} ${tgl}.docx`;
const pelKepala = (): Pegawai | undefined => dhPegPenanda().find(p => hasRole(p, ["KEPALA"]));
/** kelas + nama pelatihan tanpa kata ganda ("Petugas" + "Petugas Sakernas" → "Petugas Sakernas") */
/** isi lama sebelum diganti / disisipi Gemini (kunci: id + nama isian) */
const pelUndo = new Map<string, string>();
/** baris tombol Gemini + Urungkan + panel hasil untuk satu isian (pre = awalan data-*, k = nama isian) */
const pelGem = (id: string, k: string, pre: string, can: boolean): string => can ? `<div class="actions" style="justify-content:flex-start;margin:4px 0 0">${aiGemBtn(id + k, `data-${pre}="gem" data-gk="${k}"`)}${pelUndo.has(id + k) ? `<button class="btn sm" type="button" data-${pre}="undo" data-gk="${k}">↶ Urungkan</button>` : ""}</div>${aiGemHtml(id + k, pre, `data-gk="${k}"`)}` : "";
/** tangani tombol Gemini di editor: gem / gemx / gempakai / saranins / undo → true bila ditangani */
function pelGemKlik(a: string, b: HTMLElement, id: string, doc: Record<string, unknown>, jenis: "lpel" | "linstr", bagian: (k: string) => string, konteks: () => string, simpan: () => void, rerender: () => void): boolean {
  const k = b.dataset.gk || "", key = id + k; if (!k) return false;
  if (a === "gem"){ void aiGemRun(key, { jenis, bagian: bagian(k), teks: String(doc[k] || ""), konteks: konteks() }, rerender); return true; }
  if (a === "gemx"){ aiGemDB.delete(key); rerender(); return true; }
  if (a === "undo"){ const v = pelUndo.get(key); if (v == null) return true; doc[k] = v; pelUndo.delete(key); simpan(); rerender(); return true; }
  if (a === "gempakai" || a === "saranins"){ const g = aiGemDB.get(key); if (!g) return true;
    const baru = a === "gempakai" ? g.versi : g.items?.[+(b.dataset.si ?? -1)]?.contoh; if (!baru) return true;
    pelUndo.set(key, String(doc[k] || "")); doc[k] = a === "gempakai" ? baru : aiSisip(String(doc[k] || ""), baru); if (a === "gempakai") aiGemDB.delete(key);
    simpan(); rerender(); toast(a === "gempakai" ? "Isian diganti versi Gemini — periksa lagi; Urungkan bila tidak sesuai." : "Contoh disisipkan — sesuaikan bagian [ … ]; Urungkan bila tidak sesuai.", "ok"); return true; }
  return false;
}
const insKelasNama = (d: InsDoc): string => d.nama.toLowerCase().startsWith(d.kelas.toLowerCase() + " ") ? d.nama : `${d.kelas} ${d.nama}`.trim();
const INS_URUT = ["PERTAMA", "KEDUA", "KETIGA", "KEEMPAT", "KELIMA", "KEENAM", "KETUJUH", "KEDELAPAN", "KESEMBILAN", "KESEPULUH"];
const insFotoUrl = (d: InsDoc, id: string): string => `api/foto/lapdin-${d._id}-${id}`;
/** biodata peserta dari Daftar Hadir ST ini (bila ada) atau petugas ST: NIP & unit kerja untuk pegawai, "-" untuk mitra */
function insPesertaDari(recs: string[]): InsPeserta[] {
  const P = pegMap(), byNama = new Map(pegawai.filter(p => !isSystemPeg(p)).map(p => [dhNmKey(p.nama), p]));
  const dh = dhDB.find(x => x.recs?.some(id => recs.includes(id)));
  const nama: string[] = dh ? dh.peserta.map(p => p.n) : recs.flatMap(id => dhRec(id) ? lapTimFromRec(dhRec(id)!).map(t => P[t.peg]?.nama || t.nama) : []);
  const seen = new Set<string>();
  return nama.filter(n => { const k = dhNmKey(n); if (!k || seen.has(k)) return false; seen.add(k); return true; }).map(n => {
    const p = byNama.get(dhNmKey(n)), peg = !!p && !isMitra(p), nip = peg ? String(p!.nip || "").replace(/\s+/g, "") : "";
    return { n, jk: "", nip: nip || "-", unit: peg ? "BPS Kabupaten Maybrat" : "-" }; });
}
/** lengkapi data lama / baru dengan bawaan */
function insNorm(d: InsDoc): InsDoc {
  d.kepada ??= "Kepala BPS Kabupaten Maybrat"; d.unit ??= "BPS Kabupaten Maybrat"; d.tempat ??= "Kantor BPS Kabupaten Maybrat";
  d.peserta ??= []; d.nilai ??= []; d.masalah ??= []; d.jadwal ??= []; d.dok ??= []; return d;
}

/* ---------- buat / buka dari Surat Tugas ---------- */
function insOpenFor(r: StRecord, peg: string): void {
  if (!isPelatihan(r)){ toast("Laporan instruktur hanya untuk Surat Tugas jenis Pelatihan.", "warn"); return; }
  const pegs = insPegawai(r); peg = peg || pegs[0] || "";
  if (!pegs.includes(peg)){ toast("Instruktur harus berstatus pegawai — surat tugas ini tidak memuat pegawai yang bisa dipilih.", "warn"); return; }
  let d = insDB.find(x => x.recs?.includes(r._id!) && x.peg === peg);
  if (!d){ if (!rbGate("linstr", "create")) return; const now = new Date().toISOString(), F = computeC(r);
    const a = parseTgl(r.TGL_PERGI), b = parseTgl(r.TGL_PULANG) || a, hari: Date[] = [];
    if (a && b) for (let t = new Date(a); t <= b && hari.length < 10; t.setDate(t.getDate() + 1)) hari.push(new Date(t));
    const peserta = insPesertaDari([r._id!]);
    d = { _id: newId(), recs: [r._id!], peg, nama: String(F.MAKSUD__TUJUAN || r.kegiatan || "").trim().replace(/^pelatihan\s+(petugas\s+)?/i, ""), kota: "Maybrat", tgl: dhIsoNow(),
      peran: "Inda", kelas: "Petugas", waktu: pelWaktu(r), tembusan: "", kepada: "Kepala BPS Kabupaten Maybrat", unit: "BPS Kabupaten Maybrat",
      tempat: String(F.TEMPAT_TUJUAN || "").trim() || "Kantor BPS Kabupaten Maybrat", peserta, nilai: peserta.map(p => ({ n: p.n, v: "" })), masalah: [],
      jadwal: hari.map(t => ({ hari: `${HARI_LAP[t.getDay()]}, ${fmtDate(t)}`, acara: [] })), dok: hari.map((_, i) => ({ judul: `HARI EFEKTIF ${INS_URUT[i] || i + 1}`, foto: [] })),
      dibuat: now, diubah: now };
    insDB.push(d); insSave(); toast(`Laporan instruktur dibuat untuk ${String(pegMap()[peg]?.nama || peg).split(",")[0]} — ${peserta.length} peserta terisi; lengkapi nilai, masalah, jadwal & foto.`, "ok"); }
  insCur = d._id; if (!$("#v-linstr").classList.contains("on")) show("linstr"); else renderIns();
}
function lpelOpenFor(r: StRecord): void {
  if (!isPelatihan(r)){ toast("Laporan pelatihan hanya untuk Surat Tugas jenis Pelatihan.", "warn"); return; }
  let d = lpelDB.find(x => x.recs?.includes(r._id!));
  if (!d){ if (!rbGate("lpel", "create")) return; const now = new Date().toISOString(), ka = pelKepala(), dh = dhDB.find(x => x.recs?.includes(r._id!));
    d = { _id: newId(), recs: [r._id!], unit: "BPS Kabupaten Maybrat", judul: String(computeC(r).MAKSUD__TUJUAN || "").trim(), tujuan: "",
      pj: ka ? `Kepala BPS Kabupaten Maybrat (${ka.nama})` : "Kepala BPS Kabupaten Maybrat", teknis: "", lp: "", mk: "", tanggal: pelWaktu(r), metode: "Klasikal (Offline)",
      kelas: "1", peserta: String(dh ? dh.peserta.length : teamOf(r).codes.length), jp: "", fasil: "", nilai: "", hasil: "", tindak: "",
      lamp: Object.fromEntries(LPEL_LAMP.map(([h]) => [h, true])), dibuat: now, diubah: now };
    lpelDB.push(d); lpelSave(); toast("Laporan pelatihan dibuat dari " + computeC(r).NOMOR_ST + " — lengkapi panitia, evaluasi & lampiran.", "ok"); }
  lpelCur = d._id; if (!$("#v-lpel").classList.contains("on")) show("lpel"); else renderLpel();
}

/* ---------- tampilan ---------- */
function renderIns(): void { renderStPick("ins"); renderInsEd(); }
function renderLpel(): void { renderStPick("lpel"); renderLpelEd(); }
const pelActs = (pre: string, menu: string): string => `<td class="acts"><button class="btn sm" data-${pre}="prev" title="Pratinjau">${fi("eye")}</button><button class="btn sm pri" data-${pre}="docx" title="Unduh (.docx, format template)">.docx</button><button class="ib" data-${pre}="open" title="Edit">${fi("edit")}</button>${canDo(menu, "edit") ? `<button class="ib del" data-${pre}="del" title="Hapus">${fi("trash")}</button>` : ""}</td>`;
function renderInsList(): void {
  const list = insDB.filter(ldThOk).sort((a, b) => b.diubah.localeCompare(a.diubah));
  $("#insTbl tbody").innerHTML = list.map(d => `<tr data-insid="${esc(d._id)}"><td><div class="lt-title" data-insa="open">${esc(d.nama || "(tanpa nama pelatihan)")}</div><div class="lsub">${esc(pelStLbl(d.recs))}</div></td>
      <td>${esc(String(pegMap()[d.peg]?.nama || d.peg))}<div class="lsub">${esc(d.peran)} · kelas ${esc(d.kelas)}</div></td><td class="hide-sm" style="font-size:12.5px">${esc(d.waktu)}</td>${pelActs("insa", "linstr")}</tr>`).join("")
    || `<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Belum ada laporan instruktur — buat lewat menu Laporan › Laporan Instruktur.</td></tr>`;
  $("#insInfo").textContent = insDB.length ? `${insDB.length} laporan` : ""; $("#cInsD").textContent = String(insDB.length);
}
function renderLpelList(): void {
  const list = lpelDB.filter(ldThOk).sort((a, b) => b.diubah.localeCompare(a.diubah));
  $("#lpelTbl tbody").innerHTML = list.map(d => `<tr data-lpelid="${esc(d._id)}"><td><div class="lt-title" data-lpela="open">${esc(d.judul || "(tanpa judul)")}</div><div class="lsub">${esc(pelStLbl(d.recs))}</div></td>
      <td class="hide-sm" style="font-size:12.5px">${esc(d.tanggal)}</td><td class="num">${esc(d.peserta)}</td>${pelActs("lpela", "lpel")}</tr>`).join("")
    || `<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Belum ada laporan pelatihan — buat lewat menu Laporan › Laporan Pelatihan.</td></tr>`;
  $("#lpelInfo").textContent = lpelDB.length ? `${lpelDB.length} laporan` : ""; $("#cLpelD").textContent = String(lpelDB.length);
}
const pelHead = (judul: string, pre: string, can: boolean): string => `<div class="ltool"><h2 style="margin:0">${esc(judul)}</h2><span class="spacer"></span>
    <button class="btn" type="button" data-${pre}="close">Tutup</button><button class="btn" type="button" data-${pre}="prev">${fi("eye")} Pratinjau</button>
    ${can ? `<button class="btn" type="button" data-${pre}="save">${fi("disk")} Simpan</button>` : ""}<button class="btn pri" type="button" data-${pre}="docx">${fi("download")} Unduh .docx</button>
    ${can ? `<button class="btn del" type="button" data-${pre}="del">Hapus</button>` : ""}</div>`;
const pelStChip = (ids?: string[]): string => `<div class="dh-recs" style="margin:4px 0 10px">${(ids || []).map(dhRec).filter((r): r is StRecord => !!r).map(r => `<span class="dh-rec"><b>${esc(computeC(r).NOMOR_ST)}</b><span class="muted">${esc(String(computeC(r).MAKSUD__TUJUAN || "").slice(0, 70))} · ${teamOf(r).codes.length} orang</span></span>`).join("") || `<span class="muted">Surat tugas terkait sudah dihapus.</span>`}</div>`;
/** tabel isian baris (key = "peserta" | "nilai" | "masalah" | "jadwal.<i>") */
function insRowsHtml(key: string, rows: Record<string, string>[], cols: [string, string, string, string?][], can: boolean, tambah = "+ Tambah baris"): string {
  const dis = can ? "" : "disabled";
  return `<div class="tblwrap"><table class="ltbl dh-tbl ins-tbl"><thead><tr><th style="width:42px">No</th>${cols.map(([, l, w]) => `<th${w ? ` style="width:${w}"` : ""}>${l}</th>`).join("")}<th style="width:40px"></th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td class="muted">${i + 1}</td>${cols.map(([f, , , ph]) => `<td><input data-ir="${key}|${i}|${f}" value="${esc(r[f] || "")}" placeholder="${esc(ph || "")}" ${dis}></td>`).join("")}<td>${can ? `<button class="ib del" type="button" data-inse="rowdel" data-rk="${key}|${i}" title="Hapus baris">×</button>` : ""}</td></tr>`).join("")
      || `<tr><td colspan="${cols.length + 2}" class="muted" style="text-align:center;padding:12px">Belum ada baris.</td></tr>`}</tbody></table></div>
    ${can ? `<div class="actions" style="justify-content:flex-start;margin:6px 0 0"><button class="btn sm" type="button" data-inse="rowadd" data-rk="${key}">${tambah}</button></div>` : ""}`;
}
function renderInsEd(): void {
  const d0 = insGet(insCur), ed = $("#insEd"); if (!d0){ ed.hidden = true; ed.innerHTML = ""; return; }
  const d = insNorm(d0); ed.hidden = false; const can = canWrite("linstr"), dis = can ? "" : "disabled", p = pegMap()[d.peg];
  const f = (k: "nama" | "kota" | "waktu" | "kepada" | "unit" | "tempat", lab: string, cls: string, ph = "") => `<div class="${cls}"><label>${lab}</label><input data-insf="${k}" value="${esc(d[k] || "")}" placeholder="${esc(ph)}" ${dis}></div>`;
  const sel = (k: "peran" | "kelas", lab: string, cls: string, opts: [string, string][]) => `<div class="${cls}"><label>${lab}</label><select data-insf="${k}" ${dis}>${opts.map(([v, t]) => `<option value="${v}" ${d[k] === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div>`;
  ed.innerHTML = pelHead("Laporan Instruktur · " + String(p?.nama || d.peg).split(",")[0], "inse", can) + pelStChip(d.recs) + `
    <div class="grid">
      ${sel("peran", "Peran", "c4", [["Inda", "Instruktur Daerah (Inda)"], ["Innas", "Instruktur Nasional (Innas)"], ["Intama", "Instruktur Utama (Intama)"]])}
      ${sel("kelas", "Kelas pelatihan", "c3", [["Petugas", "Petugas"], ["Inda", "Inda"], ["Innas", "Innas"]])}
      ${f("nama", "Nama kegiatan", "c5", "Survei Angkatan Kerja Nasional (Sakernas) Februari 2026")}
      <div class="c6"><label>Instruktur</label><input value="${esc(p ? `${p.nama}${p.nip ? " · NIP " + p.nip : ""}` : d.peg)}" disabled title="Dari Surat Tugas"></div>
      ${f("unit", "Unit kerja", "c6", "BPS Kabupaten Maybrat")}
      ${f("tempat", "Tempat pelatihan", "c6", "Ruang rapat kantor BPS Kabupaten Maybrat")}${f("waktu", "Waktu pelatihan", "c6", "17 Maret 2026")}
      ${f("kota", "Tempat surat", "c3", "Maybrat")}<div class="c3"><label>Tanggal surat</label><input type="date" data-insf="tgl" value="${esc(d.tgl)}" ${dis}></div>
      ${f("kepada", "Kepada Yth.", "c6", "Kepala BPS Kabupaten Maybrat")}
      <div class="c12"><label>Ringkasan pelaksanaan <span class="muted" style="font-weight:400">(opsional — dicetak sebelum "Demikian laporan …")</span></label>
        <textarea data-insf="ringkas" rows="${Math.min(10, Math.max(2, String(d.ringkas || "").split("\n").length + 1))}" placeholder="Kata kunci: materi, jalannya kelas, keaktifan peserta, kendala — klik Gemini untuk dijadikan paragraf" ${dis}>${esc(d.ringkas || "")}</textarea>
        ${pelGem(d._id, "ringkas", "inse", can)}</div>
    </div>
    <h3 class="lp-h">Lampiran 1 · Rekapitulasi biodata peserta <span class="tag">${d.peserta!.length}</span>${can ? ` <button class="btn sm" type="button" data-inse="isiPeserta" title="Ambil lagi dari Daftar Hadir / Surat Tugas (isian JK hilang)">↻ Isi ulang dari Surat Tugas</button>` : ""}</h3>
    ${insRowsHtml("peserta", d.peserta as unknown as Record<string, string>[], [["n", "Nama", ""], ["jk", "JK", "70px", "L/P"], ["nip", "NIP", "190px"], ["unit", "Unit kerja", "190px"]], can, "+ Tambah peserta")}
    <h3 class="lp-h">Lampiran 2 · Rekapitulasi nilai peserta${can ? ` <button class="btn sm" type="button" data-inse="isiNilai" title="Daftar nama nilai = nama di Lampiran 1 (nilai yang sudah diisi tetap)">↻ Samakan nama dengan Lampiran 1</button>` : ""}</h3>
    ${insRowsHtml("nilai", d.nilai as unknown as Record<string, string>[], [["n", "Nama", ""], ["v", "Nilai", "140px", "90 / 100"]], can)}
    <h3 class="lp-h">Lampiran 3 · Daftar masalah dan pemecahan selama pelatihan</h3>
    ${insRowsHtml("masalah", d.masalah as unknown as Record<string, string>[], [["m", "Masalah", "", "Pertanyaan / masalah peserta"], ["p", "Pemecahan", "", "Jawaban / pemecahan"]], can, "+ Tambah masalah")}
    <h3 class="lp-h">Lampiran 4 · Jadwal pelatihan</h3>
    ${d.jadwal!.map((h, i) => `<div class="ins-hari"><div class="ins-hari-h"><input data-jh="${i}" value="${esc(h.hari)}" placeholder="Senin, 13 Agustus 2026" ${dis}>${can ? `<button class="ib del" type="button" data-inse="hariDel" data-hi="${i}" title="Hapus hari ini">×</button>` : ""}</div>
      ${insRowsHtml("jadwal." + i, h.acara as unknown as Record<string, string>[], [["w", "Waktu", "150px", "08.00 – 08.30"], ["isi", "Rincian", "", "Pembukaan"]], can, "+ Tambah acara")}</div>`).join("")}
    ${can ? `<button class="btn sm" type="button" data-inse="hariAdd">+ Tambah hari</button>` : ""}
    <h3 class="lp-h">Lampiran 5 · Dokumentasi pelatihan <span class="muted" style="font-weight:400;font-size:13px">· foto diperkecil otomatis (maks. 1600 px)</span></h3>
    ${d.dok!.map((g, i) => `<div class="ins-dok"><div class="ins-hari-h"><input data-dj="${i}" value="${esc(g.judul)}" placeholder="HARI EFEKTIF PERTAMA" ${dis}>${can ? `<button class="ib del" type="button" data-inse="dokDel" data-di="${i}" title="Hapus kelompok foto ini">×</button>` : ""}</div>
      <div class="ins-fotos">${g.foto.map((x, j) => `<div class="ins-foto"><img src="${esc(insFotoUrl(d, x.id))}?v=${x.v || 0}" alt="Dokumentasi ${esc(g.judul)} ${j + 1}" loading="lazy">${can ? `<button class="ib del" type="button" data-inse="fotoDel" data-di="${i}" data-fj="${j}" title="Hapus foto">×</button>` : ""}</div>`).join("")}
        ${can ? `<label class="ins-foto-add">${fi("plus")}<br>Tambah foto<input type="file" accept="image/jpeg,image/png,image/webp" multiple data-insfoto="${i}" hidden></label>` : ""}</div></div>`).join("")}
    ${can ? `<button class="btn sm" type="button" data-inse="dokAdd">+ Tambah kelompok foto (hari)</button>` : ""}
    <div class="hint" style="margin-top:10px">Tanda tangan dibiarkan kosong (ditandatangani basah).</div>`;
  lapAcPasang(ed, LAP_AC.ins);
}
function renderLpelEd(): void {
  const d = lpelGet(lpelCur), ed = $("#lpelEd"); if (!d){ ed.hidden = true; ed.innerHTML = ""; return; }
  ed.hidden = false; const can = canWrite("lpel"), dis = can ? "" : "disabled";
  type K = Exclude<keyof LpelDoc, "_id" | "recs" | "lamp" | "dibuat" | "diubah">;
  const f = (k: K, lab: string, cls: string, ph = "") => `<div class="${cls}"><label>${lab}</label><input data-lpf="${k}" value="${esc(d[k])}" placeholder="${esc(ph)}" ${dis}></div>`;
  const ta = (k: K, lab: string, ph = "", gem = false) => `<div class="c12"><label>${lab}</label><textarea data-lpf="${k}" rows="${Math.min(10, Math.max(2, d[k].split("\n").length + 1))}" placeholder="${esc(ph)}" ${dis}>${esc(d[k])}</textarea>${gem ? pelGem(d._id, k, "lpe", can) : ""}</div>`;
  ed.innerHTML = pelHead("Laporan Pelatihan · " + (d.judul || "(tanpa judul)"), "lpe", can) + pelStChip(d.recs) + `
    <h3 class="lp-h">B. Uraian singkat pelaksanaan pelatihan</h3>
    <div class="grid">
      ${f("unit", "1. Nama unit kerja", "c6")}${f("judul", "2. Judul pelatihan", "c6")}
      ${ta("tujuan", "3. Tujuan pelatihan", "Kata kunci tujuan pelatihan — klik Gemini untuk dikembangkan", true)}
      ${f("pj", "4a. Penanggung jawab pelatihan", "c6")}${f("teknis", "4b. Tim teknis substantif", "c6", "Ketua tim dan anggota")}
      ${f("lp", "4c. Tim learning partner", "c6", "Nama-nama tim learning partner")}${f("mk", "4d. Tim manajer kelas", "c6", "Nama-nama tim manajer kelas")}
      ${f("tanggal", "5. Tanggal pelaksanaan", "c4")}
      <div class="c4"><label>6. Metode pelatihan</label><select data-lpf="metode" ${dis}>${["Klasikal (Offline)", "Pembelajaran Jarak Jauh (Online)", "Blended (Online dan Offline)"].map(m => `<option ${d.metode === m ? "selected" : ""}>${m}</option>`).join("")}</select></div>
      ${f("kelas", "7. Jumlah kelas", "c2")}${f("peserta", "8. Jumlah peserta", "c2")}
      ${f("jp", "9. Total jam pelajaran (JP)", "c4", "mis. 24 JP (MOOC 8 JP, klasikal 16 JP)")}${f("nilai", "11. Nilai rata-rata peserta", "c4")}
      ${ta("fasil", "10. Nama-nama fasilitator / pengajar", "Satu nama per baris")}
      ${ta("hasil", "12. Hasil evaluasi pelatihan (ringkas)", "Kata kunci hasil evaluasi (capaian, kendala) — klik Gemini", true)}
      ${ta("tindak", "13. Tindak lanjut hasil evaluasi pelatihan", "Kata kunci tindak lanjut — klik Gemini", true)}
    </div>
    <h3 class="lp-h">C. Lampiran <span class="muted" style="font-weight:400;font-size:13px">· dicentang = "Terlampir", tidak = "-"</span></h3>
    <div class="lpel-lamp">${LPEL_LAMP.map(([h, t]) => `<label class="ck"><input type="checkbox" data-lpl="${h}" ${d.lamp[h] ? "checked" : ""} ${dis}> ${h}. ${esc(t)}</label>`).join("")}</div>`;
  lapAcPasang(ed, LAP_AC.lpel);
}

/* ---------- isi template ---------- */
async function insDocx(d0: InsDoc): Promise<Blob> {
  const d = insNorm(d0), zip = await JSZip.loadAsync(tplOf("linstr"), { base64: true });
  const doc = new DOMParser().parseFromString(await zip.file("word/document.xml")!.async("string"), "application/xml");
  const ptxt = (p: Element): string => [...p.getElementsByTagNameNS(WNS, "t")].map(t => t.textContent).join("");
  const peg = pegMap()[d.peg], nama = String(peg?.nama || ""), nip = String(peg?.nip || "").trim(), pj = INS_PERAN[d.peran];
  const isi: Record<string, string> = { "[PERAN]": `Instruktur ${pj}`.toUpperCase(), "[KELAS]": d.kelas.toUpperCase(), "[NAMA KEGIATAN]": d.nama.toUpperCase(),
    "[Tempat, Tanggal Surat]": [d.kota.trim(), dhTglTxt(d.tgl)].filter(Boolean).join(", "), "[Nama Pelatihan]": insKelasNama(d), "[Kepada]": String(d.kepada || "").trim(),
    "[Nama Kegiatan]": d.nama.trim(), "[Peran Singkat]": d.peran, "[Nama Instruktur]": nama, "[NIP]": nip || "-", "[Unit Kerja]": String(d.unit || "").trim(),
    "[Tempat Pelatihan]": String(d.tempat || "").trim(), "[Waktu Pelatihan]": d.waktu.trim(), "[Jumlah Peserta]": String(d.peserta!.length), "[Peran]": `Instruktur ${pj}` };
  for (const p of [...doc.getElementsByTagNameNS(WNS, "p")]) docxGanti(p, (s, dari) => { const re = /\[[^[\]]{2,40}\]/g; re.lastIndex = dari;
    for (let m = re.exec(s); m; m = re.exec(s)) if (m[0] in isi) return [m.index, m.index + m[0].length, isi[m[0]]]; return null; });
  /* ringkasan (opsional) → paragraf sebelum "Demikian laporan …" */
  const ringkas = String(d.ringkas || "").trim(), pDem = [...doc.getElementsByTagNameNS(WNS, "p")].find(x => /^Demikian laporan/i.test(ptxt(x).trim()));
  if (ringkas && pDem){ const r0 = [...pDem.getElementsByTagNameNS(WNS, "r")].find(r => r.getElementsByTagNameNS(WNS, "t").length), rPr = r0 ? kids(r0, "rPr")[0] : undefined;
    for (const par of ringkas.split(/\n+/).map(x => x.trim()).filter(Boolean)){
      const np = doc.createElementNS(WNS, "w:p"), pp = kids(pDem, "pPr")[0]; if (pp) np.appendChild(pp.cloneNode(true));
      const r = doc.createElementNS(WNS, "w:r"); if (rPr) r.appendChild(rPr.cloneNode(true)); const t = doc.createElementNS(WNS, "w:t"); t.setAttribute("xml:space", "preserve"); t.textContent = par; r.appendChild(t); np.appendChild(r);
      pDem.parentNode!.insertBefore(np, pDem); } }
  /* tabel lampiran: baris contoh terakhir dikloning per data */
  const setSel = (tc: Element | undefined, v: string): void => { if (!tc) return; const ts = [...tc.getElementsByTagNameNS(WNS, "t")];
    if (ts.length){ ts.forEach((t, i) => { t.textContent = i ? "" : v; }); ts[0].setAttribute("xml:space", "preserve"); return; }
    const p = kids(tc, "p")[0]; if (!p) return; const r = doc.createElementNS(WNS, "w:r"), t = doc.createElementNS(WNS, "w:t"); t.setAttribute("xml:space", "preserve"); t.textContent = v; r.appendChild(t); p.appendChild(r); };
  const tbls = [...doc.getElementsByTagNameNS(WNS, "tbl")], tt = (t: Element): string => [...t.getElementsByTagNameNS(WNS, "tc")].map(c => ptxt(c)).join(" ").replace(/\s+/g, " ");   // teks sel dipisah spasi
  const isiTabel = (cari: (s: string) => boolean, baris: string[][]): void => {
    const t = tbls.find(x => cari(tt(x))); if (!t) return; const rows = kids(t, "tr"), proto = rows[rows.length - 1]; if (!proto) return;
    for (const b of baris.length ? baris : [[]]){ const r = proto.cloneNode(true) as Element; kids(r, "tc").forEach((c, i) => setSel(c, b[i] ?? "")); t.insertBefore(r, proto); }
    t.removeChild(proto); };
  isiTabel(s => /\bJK\b/.test(s) && /Unit Kerja/i.test(s), d.peserta!.map((x, i) => [String(i + 1), x.n, x.jk, x.nip || "-", x.unit || "-"]));
  isiTabel(s => /\bNilai\b/.test(s) && !/\bJK\b/.test(s), d.nilai!.filter(x => x.n.trim() || x.v.trim()).map((x, i) => [String(i + 1), x.n, x.v]));
  isiTabel(s => /Masalah/i.test(s) && /Pemecahan/i.test(s), d.masalah!.filter(x => x.m.trim() || x.p.trim()).map((x, i) => [String(i + 1), x.m, x.p]));
  const tj = tbls.find(x => /HARI\/TANGGAL/i.test(tt(x)));
  if (tj){ const rows = kids(tj, "tr"), pHari = rows[rows.length - 2], pAcara = rows[rows.length - 1];
    if (pHari && pAcara){ for (const h of d.jadwal!){ const rh = pHari.cloneNode(true) as Element; setSel(kids(rh, "tc")[0], h.hari); kids(rh, "tc").slice(1).forEach(c => setSel(c, "")); tj.insertBefore(rh, pHari);
        for (const a of h.acara.filter(x => x.w.trim() || x.isi.trim())){ const ra = pAcara.cloneNode(true) as Element, cs = kids(ra, "tc"); setSel(cs[0], ""); setSel(cs[1], a.w); setSel(cs[2], a.isi); tj.insertBefore(ra, pHari); } }
      tj.removeChild(pHari); tj.removeChild(pAcara); } }
  /* Lampiran 5: judul hari + foto (cetakan: paragraf "[Judul Hari]" & paragraf gambar sesudahnya) */
  const pJudul = [...doc.getElementsByTagNameNS(WNS, "p")].find(x => ptxt(x).trim() === "[Judul Hari]");
  const pFoto = pJudul ? [...doc.getElementsByTagNameNS(WNS, "p")].find(x => !!x.getElementsByTagName("a:blip").length && !!(pJudul.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING)) : undefined;
  if (pJudul && pFoto){
    const anchor = pFoto.nextSibling, induk = pFoto.parentNode!;
    let rels = await zip.file("word/_rels/document.xml.rels")!.async("string"), k = 0;
    for (const g of d.dok!.filter(x => x.foto.some(f => f.w))){
      const pj2 = pJudul.cloneNode(true) as Element; docxGanti(pj2, s => { const a = s.indexOf("[Judul Hari]"); return a < 0 ? null : [a, a + 12, g.judul]; }); induk.insertBefore(pj2, anchor);
      for (const f of g.foto){ if (!f.w || !f.h) continue;
        const buf = await fetch(insFotoUrl(d, f.id)).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null); if (!buf) continue;
        const np = pFoto.cloneNode(true) as Element, dr = np.getElementsByTagNameNS(WNS, "drawing")[0]; if (!dr) continue;
        k++; const rid = `rIdIns${k}`, file = `media/instruktur${k}.jpeg`; zip.file("word/" + file, buf);
        rels = rels.replace("</Relationships>", `<Relationship Id="${rid}" Type="${RNS}/image" Target="${file}"/></Relationships>`);
        const sc = Math.min(5400000 / f.w, 3600000 / f.h), cx = Math.round(f.w * sc), cy = Math.round(f.h * sc);
        for (const el of [...dr.getElementsByTagName("*")]){
          if (el.localName === "extent" || (el.localName === "ext" && (el.parentNode as Element | null)?.localName === "xfrm")){ el.setAttribute("cx", String(cx)); el.setAttribute("cy", String(cy)); }
          if (el.localName === "docPr" || el.localName === "cNvPr"){ el.setAttribute("id", String(300 + k)); el.setAttribute("name", `Dokumentasi ${k}`); }
          if (el.localName === "blip") el.setAttributeNS(RNS, "r:embed", rid); }
        induk.insertBefore(np, anchor); } }
    zip.file("word/_rels/document.xml.rels", rels);
    induk.removeChild(pJudul); induk.removeChild(pFoto);
    const ct = await zip.file("[Content_Types].xml")!.async("string"); if (!/Extension="jpeg"/i.test(ct)) zip.file("[Content_Types].xml", ct.replace("<Default ", `<Default Extension="jpeg" ContentType="image/jpeg"/><Default `));
  }
  a4Fit(doc, await a4Hdr(zip));
  zip.file("word/document.xml", xmlOut(doc));
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
async function lpelDocx(d: LpelDoc): Promise<Blob> {
  const zip = await JSZip.loadAsync(tplOf("lpel"), { base64: true });
  const doc = new DOMParser().parseFromString(await zip.file("word/document.xml")!.async("string"), "application/xml");
  const ctxt = (c: Element): string => [...c.getElementsByTagNameNS(WNS, "t")].map(t => t.textContent).join("").replace(/\s+/g, " ").trim();
  /** tulis teks ke sel (paragraf pertama sebagai contoh gaya; baris baru → paragraf baru) */
  const isiSel = (tc: Element, v: string): void => {
    const ps = kids(tc, "p"), p0 = ps[0]; if (!p0) return;
    const r0 = kids(p0, "r").find(r => kids(r, "t").length) || kids(p0, "r")[0], rPr = r0 ? kids(r0, "rPr")[0] : undefined;
    for (const p of ps.slice(1)) tc.removeChild(p);
    const baris = v.split(/\r?\n/);
    baris.forEach((b, i) => {
      const p = i ? p0.cloneNode(true) as Element : p0;
      for (const ch of [...p.childNodes]) if (!(isEl(ch) && ch.localName === "pPr")) p.removeChild(ch);
      const r = doc.createElementNS(WNS, "w:r"); if (rPr) r.appendChild(rPr.cloneNode(true));
      const t = doc.createElementNS(WNS, "w:t"); t.setAttribute("xml:space", "preserve"); t.textContent = b; r.appendChild(t); p.appendChild(r);
      if (i) tc.appendChild(p);
    });
  };
  const LBL: [RegExp, keyof LpelDoc][] = [[/^NAMA UNIT KERJA/i, "unit"], [/^JUDUL PELATIHAN/i, "judul"], [/^TUJUAN PELATIHAN/i, "tujuan"], [/^Penanggung Jawab/i, "pj"],
    [/^Tim Teknis/i, "teknis"], [/^Tim Learning Partner/i, "lp"], [/^Tim Manajer Kelas/i, "mk"], [/^TANGGAL PELAKSANAAN/i, "tanggal"], [/^METODE PELATIHAN/i, "metode"],
    [/^JUMLAH KELAS/i, "kelas"], [/^JUML?AH PESERTA/i, "peserta"], [/^TOTAL JAM PELAJARAN/i, "jp"], [/^NAMA-NAMA FASILITATOR/i, "fasil"], [/^NILAI RATA-RATA/i, "nilai"],
    [/^HASIL EVALUASI PELATIHAN SECARA/i, "hasil"], [/^TINDAK LANJUT/i, "tindak"]];
  const lampHuruf = new Set(LPEL_LAMP.map(([h]) => h));
  for (const tr of [...doc.getElementsByTagNameNS(WNS, "tr")]){
    const cs = kids(tr, "tc"); if (cs.length < 3) continue;
    const nilaiSel = cs[cs.length - 1], label = cs.slice(0, -1).map(ctxt).filter(x => x && x !== ":");
    const hit = LBL.find(([re]) => label.some(x => re.test(x)));
    if (hit){ isiSel(nilaiSel, String(d[hit[1]] ?? "").trim()); continue; }
    const h = label.find(x => /^[A-J]$/.test(x));   // baris lampiran: huruf A–J + nama lampiran
    if (h && lampHuruf.has(h) && label.length >= 2) isiSel(nilaiSel, d.lamp[h] ? "Terlampir" : "-");
  }
  a4Fit(doc, await a4Hdr(zip));
  zip.file("word/document.xml", xmlOut(doc));
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
const insFile = (d: InsDoc): string => pelFile("Laporan Instruktur " + String(pegMap()[d.peg]?.nama || "").split(",")[0], d.nama, d.tgl);
const lpelFile = (d: LpelDoc): string => pelFile("Laporan Pelatihan", d.judul, d.tanggal.replace(/\s+/g, ""));
async function pelUnduh(make: () => Promise<Blob>, name: string): Promise<void> { try{ download(await make(), name); }catch(err){ toast("Gagal membuat dokumen: " + (err as Error).message, "err"); } }

/* ---------- aksi ---------- */
function pelHapus<T extends { _id: string }>(db: T[], d: T, nama: string): T[] | null { if (!confirm(`Hapus ${nama}?`)) return null; toast("Laporan dihapus."); return db.filter(x => x !== d); }
/** larik baris dari kunci "peserta" | "nilai" | "masalah" | "jadwal.<i>" */
const insArr = (d: InsDoc, key: string): Record<string, string>[] | undefined => { insNorm(d); const [a, i] = key.split(".");
  return (a === "jadwal" ? d.jadwal![+i]?.acara : (d as unknown as Record<string, unknown>)[a]) as Record<string, string>[] | undefined; };
$("#insEd").addEventListener("input", e => { const t = tg(e) as HTMLInputElement, d = insGet(insCur); if (!d || !canWrite("linstr")) return; insNorm(d);
  const k = t.dataset.insf, ir = t.dataset.ir, jh = t.dataset.jh, dj = t.dataset.dj;
  if (k) (d as unknown as Record<string, string>)[k] = t.value;
  else if (ir){ const [key, i, f] = ir.split("|"), arr = insArr(d, key), row = arr?.[+i]; if (!row) return; row[f] = t.value; }
  else if (jh != null){ const h = d.jadwal![+jh]; if (!h) return; h.hari = t.value; }
  else if (dj != null){ const g = d.dok![+dj]; if (!g) return; g.judul = t.value; }
  else return;
  d.diubah = new Date().toISOString(); clearTimeout(insT); insT = setTimeout(insSave, 400) as unknown as number; });
/* unggah foto dokumentasi (diperkecil seperti foto Laporan Perjalanan) */
$("#insEd").addEventListener("change", async e => {
  const t = tg(e) as HTMLInputElement, gi = t.dataset.insfoto, d = insGet(insCur); if (gi == null || !d || !canWrite("linstr")) return;
  const g = insNorm(d).dok![+gi], files = [...(t.files || [])]; t.value = ""; if (!g || !files.length) return;
  let ok = 0;
  for (const file of files){
    try{ const p = await lapPrepFoto(file), f = { id: newId() as string, w: p.w, h: p.h, v: Date.now() };
      const r = await fetch(insFotoUrl(d, f.id), { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: p.blob });
      if (r.status === 401){ gcToLogin(); return; }
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "HTTP " + r.status);
      g.foto.push(f); ok++; }
    catch(err){ toast(`Gagal mengunggah ${file.name}: ${(err as Error).message}`, "err"); }
  }
  d.diubah = new Date().toISOString(); insSave(); renderInsEd(); if (ok) toast(`${ok} foto ditambahkan ke ${g.judul || "dokumentasi"}.`, "ok");
});
$("#lpelEd").addEventListener("input", e => { const t = tg(e) as HTMLInputElement, d = lpelGet(lpelCur); if (!d || !canWrite("lpel")) return;
  const k = t.dataset.lpf, l = t.dataset.lpl; if (k) (d as unknown as Record<string, string>)[k] = t.value; else if (l) d.lamp[l] = t.checked; else return;
  if (t instanceof HTMLTextAreaElement) t.rows = Math.min(10, Math.max(2, t.value.split("\n").length + 1));
  d.diubah = new Date().toISOString(); clearTimeout(lpelT); lpelT = setTimeout(lpelSave, 400) as unknown as number; });
async function pelSimpan(save: () => void, b: HTMLElement): Promise<void> { save(); b.setAttribute("disabled", ""); const ok = await Remote.idle(); b.removeAttribute("disabled"); toast(ok ? "Laporan tersimpan di server." : "Belum tersimpan — server tidak terjangkau; akan dicoba lagi otomatis.", ok ? "ok" : "err"); }
$("#insEd").addEventListener("click", e => { const b = tg(e).closest<HTMLElement>("[data-inse]"), a = b?.dataset.inse, d = insGet(insCur); if (!a || !d) return;
  if (canWrite("linstr") && pelGemKlik(a, b!, d._id, d as unknown as Record<string, unknown>, "linstr", () => "Ringkasan pelaksanaan pelatihan oleh instruktur",
    () => [`Nama pelatihan: ${d.nama}`, `Peran: Instruktur ${INS_PERAN[d.peran]} (${d.peran}) pada kelas ${d.kelas}`, `Waktu pelatihan: ${d.waktu}`, `Tempat: ${d.tempat || ""}`, `Jumlah peserta: ${(d.peserta || []).length}`, `Instruktur: ${pegMap()[d.peg]?.nama || ""}`].join("\n"),
    () => { d.diubah = new Date().toISOString(); insSave(); }, renderInsEd)) return;
  if (canWrite("linstr") && ["rowadd", "rowdel", "hariAdd", "hariDel", "dokAdd", "dokDel", "fotoDel", "isiPeserta", "isiNilai"].includes(a)){ insNorm(d);
    const rk = b!.dataset.rk || "", [key, ri] = rk.split("|"), arr = key ? insArr(d, key) : undefined;
    if (a === "rowadd" && arr) arr.push(key === "peserta" ? { n: "", jk: "", nip: "-", unit: "-" } : key === "nilai" ? { n: "", v: "" } : key === "masalah" ? { m: "", p: "" } : { w: "", isi: "" });
    else if (a === "rowdel" && arr) arr.splice(+ri, 1);
    else if (a === "hariAdd") d.jadwal!.push({ hari: "", acara: [] });
    else if (a === "hariDel"){ const h = d.jadwal![+(b!.dataset.hi ?? -1)]; if (!h || (h.acara.length && !confirm(`Hapus hari "${h.hari}" beserta ${h.acara.length} acaranya?`))) return; d.jadwal!.splice(d.jadwal!.indexOf(h), 1); }
    else if (a === "dokAdd") d.dok!.push({ judul: `HARI EFEKTIF ${INS_URUT[d.dok!.length] || d.dok!.length + 1}`, foto: [] });
    else if (a === "dokDel"){ const g = d.dok![+(b!.dataset.di ?? -1)]; if (!g || (g.foto.length && !confirm(`Hapus "${g.judul}" beserta ${g.foto.length} fotonya?`))) return;
      for (const f of g.foto) void fetch(insFotoUrl(d, f.id), { method: "DELETE" }); d.dok!.splice(d.dok!.indexOf(g), 1); }
    else if (a === "fotoDel"){ const g = d.dok![+(b!.dataset.di ?? -1)], j = +(b!.dataset.fj ?? -1), f = g?.foto[j]; if (!f) return; void fetch(insFotoUrl(d, f.id), { method: "DELETE" }); g.foto.splice(j, 1); }
    else if (a === "isiPeserta"){ if (d.peserta!.length && !confirm("Ganti biodata peserta dengan data dari Daftar Hadir / Surat Tugas? Isian JK & suntingan hilang.")) return; d.peserta = insPesertaDari(d.recs || []); toast(`${d.peserta.length} peserta diisi ulang.`, "ok"); }
    else if (a === "isiNilai"){ const lama = new Map(d.nilai!.map(x => [dhNmKey(x.n), x.v])); d.nilai = d.peserta!.map(x => ({ n: x.n, v: lama.get(dhNmKey(x.n)) || "" })); }
    d.diubah = new Date().toISOString(); insSave(); renderInsEd(); return; }
  if (a === "close"){ insSave(); insCur = null; renderIns(); }
  else if (a === "prev") openDocPreview("Laporan Instruktur", () => insDocx(d), insFile(d));
  else if (a === "docx"){ insSave(); void pelUnduh(() => insDocx(d), insFile(d)); }
  else if (a === "save" && canWrite("linstr")){ clearTimeout(insT); void pelSimpan(insSave, b!); }
  else if (a === "del" && canWrite("linstr")){ const n = pelHapus(insDB, d, "laporan instruktur ini"); if (n){ insDB = n; insCur = null; insSave(); renderIns(); } } });
$("#lpelEd").addEventListener("click", e => { const b = tg(e).closest<HTMLElement>("[data-lpe]"), a = b?.dataset.lpe, d = lpelGet(lpelCur); if (!a || !d) return;
  if (canWrite("lpel") && pelGemKlik(a, b!, d._id, d as unknown as Record<string, unknown>, "lpel", k => ({ tujuan: "3. Tujuan pelatihan", hasil: "12. Hasil evaluasi pelatihan secara ringkas", tindak: "13. Tindak lanjut hasil evaluasi pelatihan" } as Record<string, string>)[k] || k,
    () => [`Judul pelatihan: ${d.judul}`, `Unit kerja: ${d.unit}`, `Tanggal: ${d.tanggal}`, `Metode: ${d.metode}`, `Jumlah kelas: ${d.kelas}`, `Jumlah peserta: ${d.peserta}`, d.jp ? `Total JP: ${d.jp}` : "", d.nilai ? `Nilai rata-rata peserta: ${d.nilai}` : "",
      d.tujuan && b!.dataset.gk !== "tujuan" ? `Tujuan: ${d.tujuan}` : "", d.hasil && b!.dataset.gk !== "hasil" ? `Hasil evaluasi: ${d.hasil}` : ""].filter(Boolean).join("\n"),
    () => { d.diubah = new Date().toISOString(); lpelSave(); }, renderLpelEd)) return;
  if (a === "close"){ lpelSave(); lpelCur = null; renderLpel(); }
  else if (a === "prev") openDocPreview("Laporan Pelatihan", () => lpelDocx(d), lpelFile(d));
  else if (a === "docx"){ lpelSave(); void pelUnduh(() => lpelDocx(d), lpelFile(d)); }
  else if (a === "save" && canWrite("lpel")){ clearTimeout(lpelT); void pelSimpan(lpelSave, b!); }
  else if (a === "del" && canWrite("lpel")){ const n = pelHapus(lpelDB, d, `laporan pelatihan "${d.judul}"`); if (n){ lpelDB = n; lpelCur = null; lpelSave(); renderLpel(); } } });
$("#insTbl").addEventListener("click", e => { const t = tg(e), a = t.closest<HTMLElement>("[data-insa]")?.dataset.insa, d = insGet(t.closest<HTMLElement>("[data-insid]")?.dataset.insid || null); if (!a || !d) return;
  if (a === "open"){ insCur = d._id; show("linstr"); }
  else if (a === "prev") openDocPreview("Laporan Instruktur", () => insDocx(d), insFile(d));
  else if (a === "docx") void pelUnduh(() => insDocx(d), insFile(d));
  else if (a === "del" && canDo("linstr", "edit")){ const n = pelHapus(insDB, d, "laporan instruktur ini"); if (n){ insDB = n; if (insCur === d._id) insCur = null; insSave(); renderInsList(); } } });
$("#lpelTbl").addEventListener("click", e => { const t = tg(e), a = t.closest<HTMLElement>("[data-lpela]")?.dataset.lpela, d = lpelGet(t.closest<HTMLElement>("[data-lpelid]")?.dataset.lpelid || null); if (!a || !d) return;
  if (a === "open"){ lpelCur = d._id; show("lpel"); }
  else if (a === "prev") openDocPreview("Laporan Pelatihan", () => lpelDocx(d), lpelFile(d));
  else if (a === "docx") void pelUnduh(() => lpelDocx(d), lpelFile(d));
  else if (a === "del" && canDo("lpel", "edit")){ const n = pelHapus(lpelDB, d, `laporan pelatihan "${d.judul}"`); if (n){ lpelDB = n; if (lpelCur === d._id) lpelCur = null; lpelSave(); renderLpelList(); } } });

/* ---------- Pilihan (dropdown) kolom isian grup Laporan ----------
   Kolom diberi data-ac="opsi:<grup>" → kotak saran (#acBox) langsung terbuka saat diklik, bisa disaring dengan mengetik, tetap boleh diketik bebas.
   Pilihan = data aplikasi (pegawai, jabatan, kampung, nomor surat, …) + isian yang pernah dipakai di laporan lain. */
const uniq = (xs: unknown[]): string[] => { const seen = new Set<string>(), out: string[] = []; for (const x of xs){ const v = String(x ?? "").trim(); const k = v.toLowerCase(); if (v && v !== "-" && !seen.has(k)){ seen.add(k); out.push(v); } } return out; };
const LAP_AC: Record<"lap" | "kak" | "dh" | "und" | "ins" | "lpel", Record<string, string>> = {
  lap: { '[data-lh="judul"]': "judulHari", '[data-lc="cap"]': "keteranganFoto" },
  kak: { '[data-kf="kl"]': "kl", '[data-kf="pjJab"]': "jabatanPJ" },
  dh: { '[data-dhf="judul"]': "judulDH", '[data-dhf="kegiatan"]': "kegiatan", '[data-dhf="unit"]': "unit", '[data-dhf="tempat"]': "tempat", '[data-dhp="j"]': "jabatan" },
  und: { '[data-unf="nomor"]': "nomor", '[data-unf="kegiatan"]': "kegiatan", '[data-unf="penerima"]': "kepada", '[data-unf="waktu"]': "jam", '[data-unf="tempat"]': "tempat", '[data-unp="j"]': "jabatan" },
  ins: { '[data-insf="nama"]': "kegiatan", '[data-insf="kota"]': "kota", '[data-insf="kepada"]': "kepada", '[data-insf="unit"]': "unit", '[data-insf="tempat"]': "tempat",
    '[data-ir$="|jk"]': "jk", '[data-ir$="|unit"]': "unit", '[data-ir^="jadwal."][data-ir$="|w"]': "jamSesi", '[data-ir^="jadwal."][data-ir$="|isi"]': "acara", '[data-dj]': "hariEfektif" },
  lpel: { '[data-lpf="unit"]': "unit", '[data-lpf="judul"]': "judulPel", '[data-lpf="pj"]': "pj", '[data-lpf="teknis"]': "pegawai", '[data-lpf="lp"]': "pegawai", '[data-lpf="mk"]': "pegawai",
    '[data-lpf="kelas"]': "angka", '[data-lpf="jp"]': "jp" }
};
/** pasang data-ac pada kolom editor (dipanggil di akhir render editor) */
function lapAcPasang(root: HTMLElement, peta: Record<string, string>): void {
  for (const [sel, grup] of Object.entries(peta)) for (const el of root.querySelectorAll<HTMLInputElement>(sel)){
    if (el.tagName !== "INPUT" || el.disabled || el.readOnly) continue; el.dataset.ac = "opsi:" + grup; el.setAttribute("autocomplete", "off"); }
}
/** daftar pilihan per grup: [nilai, keterangan kecil] */
function lapOpsi(grup: string): [string, string][] {
  const pegs = pegawai.filter(p => !isSystemPeg(p)), pegOnly = pegs.filter(p => !isMitra(p)), kam = kampungDB.map(k => `Kampung ${k.kampung}`);
  const dipakai = (f: (x: Record<string, unknown>) => unknown): string[] => uniq([...dhDB, ...undDB, ...insDB, ...lpelDB].map(x => f(x as unknown as Record<string, unknown>)));
  const t = (xs: string[], ket = ""): [string, string][] => uniq(xs).map(v => [v, ket]);
  switch (grup){
    case "tempat": return [...t(["Kantor BPS Kabupaten Maybrat", "Ruang rapat kantor BPS Kabupaten Maybrat", "Aula Kantor BPS Kabupaten Maybrat"], "kantor"), ...t(dipakai(x => x.tempat), "pernah dipakai"), ...t(kam, "kampung")];
    case "kota": return t(["Maybrat", "Kumurkek", "Ayamaru", ...dipakai(x => x.kota)]);
    case "kepada": return t(["Kepala BPS Kabupaten Maybrat", "Kepala BPS Provinsi Papua Barat Daya", "Kepala Pusdiklat BPS", "Nama-nama terlampir", ...dipakai(x => x.kepada), ...dipakai(x => x.penerima)]);
    case "unit": return t(["BPS Kabupaten Maybrat", "BPS Provinsi Papua Barat Daya", "-", ...dipakai(x => x.unit)]);
    case "jam": return t(["08.00 WIT s.d. selesai", "09.00 WIT s.d. selesai", "08.00 – 16.00 WIT", "08.00 – 12.00 WIT", "13.00 WIT s.d. selesai", ...dipakai(x => x.waktu)]);
    case "jamSesi": return t(["08.00 - 08.30", "08.30 - 10.00", "10.00 - 10.15", "10.15 - 12.00", "12.00 - 13.00", "13.00 - 14.30", "14.30 - 15.00", "15.00 - 15.30", "15.30 - 16.30", "16.30 - 18.00",
      ...insDB.flatMap(x => (x.jadwal || []).flatMap(h => h.acara.map(a => a.w)))]);
    case "acara": return t(["Pembukaan", "Metodologi", "Coffee break", "Ishoma", "Konsep dan definisi", "Praktik wawancara", "Praktik mandiri", "Ujian / evaluasi", "Penutupan",
      ...insDB.flatMap(x => (x.jadwal || []).flatMap(h => h.acara.map(a => a.isi)))]);
    case "hariEfektif": return t(["HARI EFEKTIF PERTAMA", "HARI EFEKTIF KEDUA", "HARI EFEKTIF KETIGA", "HARI EFEKTIF KEEMPAT", "HARI EFEKTIF KELIMA", "PEMBUKAAN", "PENUTUPAN"]);
    case "jk": return [["L", "laki-laki"], ["P", "perempuan"]];
    case "jabatan": return [...t(["Mitra Statistik", "Innas", "Inda", "Petugas Pendataan Lapangan", "Petugas Pemeriksaan Lapangan"]), ...t(pegs.map(p => String(p.jabatan || "")), "jabatan pegawai")];
    case "kegiatan": return [...t(dipakai(x => x.kegiatan ?? x.nama), "pernah dipakai"), ...t(records.filter(r => isPelatihan(r)).map(r => String(computeC(r).MAKSUD__TUJUAN || "").replace(/^pelatihan\s+(petugas\s+)?/i, "")), "dari surat tugas pelatihan")];
    case "judulPel": return t([...dipakai(x => x.judul), ...records.filter(r => isPelatihan(r)).map(r => String(computeC(r).MAKSUD__TUJUAN || ""))]);
    case "judulDH": return t(["DAFTAR HADIR", "DAFTAR HADIR PELATIHAN PETUGAS", "DAFTAR HADIR RAPAT", "DAFTAR HADIR KEGIATAN", ...dhDB.map(x => x.judul)]);
    case "nomor": return [...suratDB].sort((a, b) => String(b.tgl || "").localeCompare(String(a.tgl || ""))).slice(0, 300).map(x => [nsNomor(x), String(x.perihal || "").slice(0, 60)]);
    case "pj": return [...t(["Kepala BPS Kabupaten Maybrat"]), ...pegOnly.filter(p => hasRole(p, ["KEPALA", "PLT"])).map(p => [`Kepala BPS Kabupaten Maybrat (${p.nama})`, "kepala"] as [string, string])];
    case "pegawai": return pegOnly.map(p => [p.nama, String(p.jabatan || "")] as [string, string]);
    case "angka": return t(["1", "2", "3", "4", "5"]);
    case "jp": return t(["8 JP", "16 JP", "24 JP", "32 JP", "40 JP", ...dipakai(x => x.jp)]);
    case "kl": return t(["Badan Pusat Statistik (BPS)"]);
    case "jabatanPJ": return t(["Kepala BPS Kabupaten Maybrat", "Ketua Tim", ...pegOnly.map(p => String(p.jabatan || ""))]);
    case "judulHari": return t(["Pembukaan Kegiatan dan Sesi Materi Hari Pertama", "Perjalanan Berangkat", "Pelaksanaan Pendataan Lapangan", "Pengawasan dan Pemeriksaan Lapangan", "Perjalanan Pulang", "Penutupan Kegiatan",
      ...lapDB.flatMap(l => l.hari.map(h => h.judul))]);
    case "keteranganFoto": return t(["Pembukaan kegiatan", "Pelaksanaan wawancara dengan responden", "Pengawasan lapangan", "Foto bersama", ...lapDB.flatMap(l => l.foto.map(f => f.cap))]);
  }
  return [];
}
function lapOpsiAc(grup: string, q: string): AcItem[] {
  const toks = acNorm(q).split(/\s+/).filter(Boolean), out: AcItem[] = [], ada = new Set<string>();
  for (const [v, ket] of lapOpsi(grup)){ const kunci = acNorm(v); if (ada.has(kunci)) continue; ada.add(kunci);   // nilai sama dari sumber berbeda → sekali
    const h = acNorm(v + " " + ket); if (toks.length && !toks.every(t => h.includes(t))) continue;
    out.push({ v, html: `<b>${acHi(v, toks)}</b>${ket ? ` <span class="muted" style="font-size:12px">· ${esc(ket)}</span>` : ""}`, score: acNorm(v).startsWith(toks[0] || "") ? 2 : 1 });
    if (out.length >= 60) break; }
  return toks.length ? out.sort((a, b) => b.score - a.score) : out;
}
/* klik kolom pilihan → daftar langsung terbuka (juga saat kolom sudah fokus) */
document.addEventListener("click", e => { const t = tg(e).closest?.<HTMLInputElement>('input[data-ac^="opsi:"]'); if (!t || t.disabled || t.readOnly) return;
  if (AC.el === t && !$("#acBox").hidden) return; acOpen(t, true); });
