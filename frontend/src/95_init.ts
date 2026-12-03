/* ================= nav & init ================= */
/** true saat tombol kembali/maju browser: show() tidak menambah riwayat */
let _navPop = false;
const grpOf = (g: Element) => ({ head: g.querySelector<HTMLElement>(".grp")!, items: g.querySelector<HTMLElement>(".grp-items")! });
function show(v: string): void {
  if (!can(v)){ toast("Anda tidak punya akses ke menu itu. Hubungi Admin untuk membukanya.", "warn"); v = "home"; }
  curView = v; rbViewMode(v);
  if (v === "users") renderUsers();
  if (v !== "list" && listOnly) listClearOnly();   // filter "Perlu tindakan" hanya berlaku sekali buka
  $$("nav button[data-v]").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  for (const g of $$("nav .navgroup")){ const inG = !!g.querySelector(`[data-v="${v}"]`); grpOf(g).head.classList.toggle("has-on", inG); if (inG && grpOf(g).items.hidden) setGrpOpen(g, true); }
  const nbtn = $(`nav button[data-v="${v}"]`), nb = nbtn && nbtn.querySelector("span"); if (nb) $("#pageTitle").textContent = nbtn.dataset.title || nb.textContent;
  document.title = ($("#pageTitle").textContent || "Beranda") + " — GrandCodex";
  const grpL = nbtn?.closest<HTMLInputElement>(".navgroup")?.querySelector(".grp span")?.textContent; $("#pageSub").textContent = grpL && nb ? `${grpL} › ${nb.textContent}` : "BPS Kabupaten Maybrat";
  if (!_navPop && location.hash !== "#" + v) try{ history.pushState({ v }, "", "#" + v); }catch(e){}
  window.scrollTo({ top: 0 });
  document.body.classList.remove("open"); $$(".view").forEach(s => s.classList.toggle("on", s.id === "v-" + (v === "up" ? "tup" : v === "dukman" ? "rab" : v))); if (v === "mass") updateMassInfo(); if (v === "set") renderRabAkun(); if (v === "pok") renderPOK(); if (v === "tpl" && !tplState) loadTplEditor(); if (v === "home") renderHome(); if (v === "honor" && !hoCur) renderHonorList(); if (v === "rpd") renderRpd(); if (v === "tup" || v === "up"){ if (tupMode !== v) tupOpen.clear(); tupMode = v; renderTup(); } if (v === "revisi") renderRev(); if (v === "lapdin") renderLap(); if (v === "kak") renderKak(); if (v === "dhadir") renderDh(); if (v === "undangan") renderUnd(); if (v === "linstr") renderIns(); if (v === "lpel") renderLpel(); if (v === "spj"){ spjTh = ""; renderSpj(); } if (v === "lapdaftar"){ ldTh = ""; renderLapDaftar(); } if (v === "rab" || v === "dukman"){ const m = v === "dukman" ? "dukman" : "ppis"; if (rabMode !== m){ rabMode = m; if (!rabDoc()) rabCur = null; $<HTMLSelectElement>("#rabRo").value = ""; $("#rabRoQ").value = ""; } renderRab(); } if (v === "rablist") renderRabList(); if (v === "set"){ renderDefTarif(); renderFa16(); } if (v === "nomor"){ if (!nsIn("tgl").value) nsReset(); renderNsFmt(); renderSurat(); nsPreview(); } }
/* tautan pindah halaman [data-nav] (Pengaturan › Edit teks template, Edit teks › Kelola file template); [data-go] tetap milik Beranda, Daftar Laporan & dialog Cetak */
document.addEventListener("click", e => { const g = tg(e).closest<HTMLElement>("[data-nav]"); if (!g) return; e.preventDefault(); show(g.dataset.nav ?? "home"); });
/** pop-up perubahan belum disimpan → "save" | "discard" | "cancel" */
function askUnsaved(nama: string): Promise<"save" | "discard" | "cancel"> {
  const d = $<HTMLDialogElement>("#dUnsaved");
  $("#unsMsg").innerHTML = `Ada isian di <b>${esc(nama)}</b> yang belum disimpan. Simpan dulu sebelum lanjut?`;
  return new Promise(ok => { d.returnValue = ""; d.addEventListener("close", () => ok((d.returnValue || "cancel") as "save" | "discard" | "cancel"), { once: true }); d.showModal(); });
}
/** klik menu: (1) menu yang sedang dibuka punya isian belum disimpan → tanya simpan / buang / batal; (2) menu tujuan dibuka baru / bersih
    (juga saat menu yang sama diklik ulang). Membuka data tertentu dari daftar (mis. Daftar RAB → RAB) tidak lewat sini. */
async function navGo(v: string): Promise<void> {
  const ed = NAV_ED[curView];
  if (ed && ed.dirty()){
    const a = await askUnsaved(ed.nama);
    if (a === "cancel") return;
    if (a === "save"){ const ok = await ed.save(); if (!ok) return; }
    else (ed.discard || ed.reset)();
  }
  NAV_ED[v]?.reset();
  show(v);
}
$$("nav button[data-v]").forEach(b => b.onclick = () => { void navGo(b.dataset.v ?? "home"); });
/* ---- menu editor: apa itu "belum disimpan" dan "baru / bersih" ---- */
$("#v-form").addEventListener("input", e => { if (e.isTrusted) formDirty = true; }, true);
$("#v-form").addEventListener("change", e => { if (e.isTrusted) formDirty = true; }, true);
NAV_ED.form = { nama: "Surat Tugas Personal", dirty: () => formDirty,
  save: () => { const r = save(); if (r){ formDirty = false; toast(`✓ Berhasil disimpan ke Daftar: ${compute(r).NOMOR_ST}`); } return !!r; },
  reset: () => { newForm(); formDirty = false; } };
NAV_ED.mass = { nama: "Surat Tugas Kolektif", dirty: () => { const c = readCommon(); return !!(massRows.length || c.kegiatan || c.MAK || c.MAKSUD__TUJUAN); },
  save: () => { $("#mSaveAll").click(); return false; },   // dialog simpan kolektif terbuka; pengguna menuntaskannya di sana
  reset: () => {}, discard: () => resetMass() };
NAV_ED.dukman = { nama: "Belanja Dukman baru", dirty: () => NAV_ED.rab.dirty(), save: () => NAV_ED.rab.save(), reset: () => NAV_ED.rab.reset() };
NAV_ED.rab = { nama: "RAB baru", dirty: () => (!rabDoc() || $("#rabHead").dataset.new === "1") && !!($<HTMLSelectElement>("#rabRo").value || $("#rabNama").value.trim() || rabSecSel.size),
  save: () => { const n0 = rabDB.length; rabNew(); return rabDB.length > n0; },
  reset: () => { rabCur = null; LS.set("st.rabCur", null); $("#rabHead").dataset.new = "1"; rabSecSel = new Set(); rabSecOpen = false; rabSecAll = false;
    $("#rabNama").value = ""; $<HTMLSelectElement>("#rabRo").value = ""; $("#rabRoQ").value = ""; } };
const hoDirty = (): boolean => !!hoCur && hoCur.rows.length > 0 && JSON.stringify(hoCur) !== JSON.stringify(hoSaved || {});
NAV_ED.honor = { nama: "Honor Petugas", dirty: hoDirty, save: () => { $("#hoSave").click(); return !hoDirty(); }, reset: () => { if (hoCur) closeHonor(); } };
const revDirty = (): boolean => !!revEdit || $$<HTMLInputElement>("#revForm [data-rv]").some(e => e.dataset.rv !== "tgl" && e.value.trim() !== "") || !!$("#revDet").value.trim() || !!$("#revMak").value.trim();
NAV_ED.revisi = { nama: "Permintaan Revisi", dirty: revDirty, save: () => { $("#revSave").click(); return !revDirty(); }, reset: () => revReset() };
const nsDirty = (): boolean => !!nsEdit || !!nsIn("perihal").value.trim();
NAV_ED.nomor = { nama: "Nomor Surat", dirty: nsDirty, save: async () => { $("#nsSave").click(); await new Promise(r => setTimeout(r, 300)); return !nsDirty(); }, reset: () => nsReset() };
/* Laporan Perjalanan & KAK tersimpan otomatis: cukup dikirim dulu, lalu dibuka bersih */
NAV_ED.lapdin = { nama: "Laporan Perjalanan", dirty: () => false, save: () => true,
  reset: () => { lapSave(); lapCur = null; const q = document.querySelector<HTMLInputElement>('.stpk[data-stpk="lap"] [data-stpk-q]'); if (q) q.value = ""; } };
NAV_ED.kak = { nama: "KAK", dirty: () => false, save: () => true, reset: () => { kakSave(); kakCur = null; $<HTMLSelectElement>("#kakRo").value = ""; } };
NAV_ED.dhadir = { nama: "Daftar Hadir", dirty: () => false, save: () => true, reset: () => { dhSave(); dhCur = null; } };
NAV_ED.undangan = { nama: "Undangan", dirty: () => false, save: () => true, reset: () => { undSave(); undCur = null; } };
NAV_ED.linstr = { nama: "Laporan Instruktur", dirty: () => false, save: () => true, reset: () => { insSave(); insCur = null; } };
NAV_ED.lpel = { nama: "Laporan Pelatihan", dirty: () => false, save: () => true, reset: () => { lpelSave(); lpelCur = null; } };
/** menu tanpa hak buat/ubah → mode lihat saja: isian dikunci (kecuali pencarian & filter), tombol hapus disembunyikan, ada keterangan di atas */
function rbViewMode(v: string): void {
  const sec = document.getElementById("v-" + (v === "up" ? "tup" : v)); if (!sec) return;
  /* Daftar Laporan tidak punya data sendiri: tombol ubah / hapus di tiap baris diatur menurut menu asalnya */
  const ro = v !== "home" && v !== "users" && v !== "lapdaftar" && !canWrite(v) && !canDo(v, "approve");
  sec.classList.toggle("ro", ro);
  let b = sec.querySelector<HTMLElement>(":scope > .ro-banner");
  if (ro && !b){ b = document.createElement("div"); b.className = "ro-banner"; sec.prepend(b); }
  if (b){ b.hidden = !ro; b.innerHTML = `${fi("lock")} <b>Mode lihat saja</b> — akun Anda (${esc(GC_USER.role)}) hanya punya hak melihat${canDo(v, "export") ? " & mengunduh" : ""} di menu ini.`; }
}
/* ekspor Excel dari menu mana pun lewat XLSX.writeFile → perlu hak export di menu yang sedang dibuka */
{ const X = XLSX as unknown as { writeFile: (...a: unknown[]) => unknown }, wf = X.writeFile.bind(X); X.writeFile = (...a: unknown[]) => rbGate(curView, "export") ? wf(...a) : undefined; }
function setGrpOpen(g: HTMLElement, open: boolean): void { grpOf(g).items.hidden = !open; grpOf(g).head.setAttribute("aria-expanded", open ? "true" : "false"); LS.set("st.nav." + g.dataset.grp, open); }
for (const g of $$("nav .navgroup")){
  grpOf(g).head.onclick = () => setGrpOpen(g, grpOf(g).items.hidden === true);
  setGrpOpen(g, !!LS.get("st.nav." + g.dataset.grp, g.dataset.grp === "st"));
}
const isMobile = () => matchMedia("(max-width:900px)").matches;
if (LS.get("st.sideCollapsed", false)) document.body.classList.add("collapsed");
$("#burger").onclick = () => {
  if (isMobile()) document.body.classList.toggle("open");
  else { document.body.classList.toggle("collapsed"); LS.set("st.sideCollapsed", document.body.classList.contains("collapsed")); }
};
$("#scrim").onclick = () => document.body.classList.remove("open");
/* tautan lewati menu: tombol (bukan href="#…", karena hash dipakai untuk pindah halaman) yang memindah fokus ke isi */
$("#skipMain").onclick = () => { document.body.classList.remove("open"); $<HTMLElement>("#main").focus(); };
/* ================= POK tab ================= */
let pokOpen = new Set<string>();
function pokSetYear(y0: string | number): void { const y = String(y0), p = pokGet(y); if (!p) return; pokYear = y; pokDB = p; LS.set("st.pokYear", y); _use = null; _kIdx = null; _dataVer++; pokOpen.clear(); renderAll(); toast(`POK aktif: T.A. ${y} — dipakai untuk Surat Tugas & Honor.`); }
function renderPokImpYear(): void {
  const el = $<HTMLSelectElement>("#pokImpYear"), cur = el.value, cy = new Date().getFullYear();
  const ys = [...new Set([...pokYears(), ...[cy - 1, cy, cy + 1, cy + 2].map(String)])].sort();
  el.innerHTML = `<option value="">— Pilih tahun POK —</option>` + ys.map(y => `<option value="${y}">T.A. ${y}${pokYearsL.includes(y) ? " (ganti)" : " (baru)"}</option>`).join("");
  el.value = ys.includes(cur) ? cur : ""; $("#pokImpBtn").classList.toggle("off", !el.value);
}
$("#pokImpYear").addEventListener("change", e => $("#pokImpBtn").classList.toggle("off", !tg(e).value));
$("#pokImpBtn").addEventListener("click", e => { if (!$("#pokImpYear").value){ e.preventDefault(); $("#pokImpYear").focus(); toast("Pilih dulu tahun POK yang akan diimpor."); } });
function renderPokYears(): void {
  renderPokImpYear();
  const cy = String(new Date().getFullYear());
  $("#pokYears").innerHTML = pokYears().map(y => { const p0 = pokGet(y), m0: PokMeta = p0?.meta || {}, on = y === pokYear;
    return `<div class="pyc ${on ? "on" : ""}" data-py="${esc(y)}" title="${on ? "POK aktif" : "Klik untuk menjadikan POK aktif"}"><b>T.A. ${esc(y)}</b>${on ? `<span class="tag ok">aktif</span>` : ""}${y === cy ? `<span class="tag">tahun berjalan</span>` : ""}${m0.draft ? `<span class="tag warn">rancangan</span>` : ""}
      <small>${(p0?.akun || []).length} akun${m0.tanggal ? " · per " + esc(m0.tanggal) : m0.draft ? " · salinan POK " + esc(m0.dasar || "") : ""}</small>${on ? "" : `<button type="button" class="x" data-pydel="${esc(y)}" title="Hapus POK T.A. ${esc(y)}">×</button>`}</div>`; }).join("")
    + `<span class="muted" style="font-size:12px;align-self:center">Impor POK tahun lain tidak mengubah POK aktif.</span>`;
}
$("#pokYears").addEventListener("click", e => {
  const del = tg(e).closest<HTMLInputElement>("[data-pydel]")?.dataset.pydel;
  if (del){ if (!confirm(`Hapus POK T.A. ${del} dari aplikasi?\nRPD/TUP/Revisi tahun ${del} tetap tersimpan.`)) return; pokDrop(del); if (typeof angYear !== "undefined" && angYear === del) angSetYear(pokYear, true); renderPOK(); toast(`POK T.A. ${del} dihapus.`); return; }
  const y = tg(e).closest<HTMLInputElement>("[data-py]")?.dataset.py; if (y && y !== pokYear) pokSetYear(y);
});
function renderPOK(): void {
  renderPokYears();
  const U = usage(), q = $("#qpok").value.trim().toLowerCase(), pj = $("#pokPerjadin").checked;
  const m = pokDB.meta || {}; $("#pokThn").textContent = String(m.tahun || pokYear);
  $("#pokMeta").textContent = [m.satker, "T.A. " + (m.tahun || pokYear), m.tanggal && "per " + m.tanggal, m.draft && "rancangan (salinan POK " + m.dasar + ")"].filter(Boolean).join(" · ");
  const all = pokDB.akun, perj = all.filter(a => /^5241/.test(a.akun));
  const sum = (arr: PokAkun[], f: (a: PokAkun) => number) => arr.reduce((s, a) => s + f(a), 0);
  const used = (a: PokAkun) => U[a.mak]?.j || 0;
  const outside = records.filter(r => r.MAK && !pokMap()[normMak(r.MAK)]).length;
  $("#pokKpi").innerHTML = [
    ["Alokasi (semua akun)", "Rp " + rupiah(m.alokasi || sum(all, a => a.pagu))],
    ["Pagu perjalanan dinas", "Rp " + rupiah(sum(perj, a => a.pagu))],
    ["Blokir perjalanan dinas", "Rp " + rupiah(sum(perj, a => a.blokir))],
    ["Terpakai oleh ST", "Rp " + rupiah(sum(perj, used))],
    ["Sisa perjalanan dinas", "Rp " + rupiah(sum(perj, a => a.pagu - a.blokir - used(a)))],
    ["ST dengan MAK di luar POK", outside + " surat"]
  ].map(([k, v]) => `<div class="kpi"><small>${k}</small><b>${v}</b></div>`).join("");
  const rows = all.filter(a => (!pj || /^5241/.test(a.akun)) && (!q || [a.mak, a.akun, a.nama, a.ro, a.roNama, a.kompNama, a.kegNama, ...a.items.map(i => i.u)].join(" ").toLowerCase().includes(q)));
  /* layout Rincian Kertas Kerja Satker (RKKS): baris induk Kegiatan → RO → Komponen → Sub komponen (data-lv), baris akun, baris detil "-".
     Jumlah baris induk = jumlah pagu akun yang tampil di bawahnya. Pembagian halaman dihitung per akun (baris induk ikut akun yang tampil). */
  const showDet = $<HTMLInputElement>("#pokDetil").checked, tot = (f: (a: PokAkun) => boolean) => rows.filter(f).reduce((s0, a) => s0 + a.pagu, 0);
  const hdr = (lv: number, kode: string, ur: string, jml: number) => `<tr class="rk rk${lv}" data-lv="${lv}"><td class="rk-k">${esc(kode)}</td><td class="rk-u">${esc(ur)}</td><td class="num">${rupiah(jml)}</td><td colspan="3"></td></tr>`;
  let k0 = "", r0 = "", c0 = "", s0 = "", html = rows.length ? hdr(0, m.satker?.match(/\d{6}/)?.[0] || "", String(m.satker || "Satuan kerja").replace(/\s*\(?\d{6}\)?\s*/, " ").trim() + ` · T.A. ${m.tahun || pokYear}`, rows.reduce((t, a) => t + a.pagu, 0)) : "";
  for (const a of rows){
    if (a.keg !== k0){ k0 = a.keg; r0 = c0 = s0 = ""; html += hdr(1, a.keg, a.kegNama, tot(x => x.keg === a.keg)); }
    if (a.ro !== r0){ r0 = a.ro; c0 = s0 = ""; html += hdr(2, a.ro, a.roNama, tot(x => x.ro === a.ro)); }
    if (a.komp !== c0){ c0 = a.komp; s0 = ""; html += hdr(3, a.komp, a.kompNama || "", tot(x => x.ro === a.ro && x.komp === a.komp)); }
    if (a.sub && a.sub !== s0){ s0 = a.sub; html += hdr(4, a.sub, a.sub === "A" && !rows.some(x => x.ro === a.ro && x.komp === a.komp && x.sub !== "A") ? "Tanpa sub komponen" : `Sub komponen ${a.sub}`, tot(x => x.ro === a.ro && x.komp === a.komp && x.sub === a.sub)); }
    const u = used(a), sisa = a.pagu - a.blokir - u, avail = a.pagu - a.blokir, pct = avail > 0 ? Math.min(100, u / avail * 100) : (u ? 100 : 0), buka = showDet !== pokOpen.has(a.mak);
    html += `<tr class="pk rk-ak" data-mak="${esc(a.mak)}" title="MAK ${esc(a.mak)} — klik untuk ${buka ? "menutup" : "membuka"} detil"><td class="rk-k">${esc(a.akun)}</td><td class="rk-u"><b>${esc(a.nama)}</b>${a.blokir ? ` <span class="tag warn">blokir Rp ${rupiah(a.blokir)}</span>` : ""}</td>
      <td class="num"><b>${rupiah(a.pagu)}</b></td><td class="num">${rupiah(u)}<div class="muted" style="font-size:11px">${U[a.mak]?.n || 0} ST</div></td>
      <td class="num"><b class="${sisa < 0 ? "bad" : ""}">${rupiah(sisa)}</b><div class="bar"><i class="${sisa < 0 ? "over" : ""}" style="width:${pct.toFixed(0)}%"></i></div></td>
      <td><button class="btn sm" data-use="${esc(a.mak)}">Pakai</button></td></tr>`;
    if (buka) html += a.items.map(i => `<tr class="items rk-d"><td></td><td class="rk-u">– ${esc(i.u)}${i.b ? ` <span class="tag warn" title="diblokir (tanda * di POK)">*</span>` : ""}</td><td class="num">${rupiah(i.j)}</td><td colspan="3"></td></tr>`).join("");
  }
  $("#tPok tbody").innerHTML = html || `<tr><td colspan="6" class="muted">Tidak ada MAK yang cocok.</td></tr>`;
}
/* ---------- ekspor POK → Excel dengan susunan Rincian Kertas Kerja Satker (RKKS) ----------
   Kolom mengikuti unduhan SAKTI: A kode · D uraian (D:F digabung) · baris detil: D "-" + E uraian · G volume+satuan · H harga satuan · I jumlah biaya · J SD/CP ("*" = blokir).
   Susunan ini sama dengan yang dibaca parsePOKRows, jadi berkasnya bisa diimpor kembali. Seluruh POK T.A. aktif (tanpa filter tampilan). */
function pokXlsx(): void {
  const P = pokDB, m = P.meta || {}, th = String(m.tahun || pokYear), A = P.akun; if (!A.length) return toast("POK T.A. " + th + " belum ada.", "warn");
  const sum = (f: (a: PokAkun) => boolean): number => A.filter(f).reduce((s, a) => s + a.pagu, 0), total = A.reduce((s, a) => s + a.pagu, 0);
  const aoa: XCell[][] = [], merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];
  const mg = (r: number, c0: number, c1: number): void => { merges.push({ s: { r, c: c0 }, e: { r, c: c1 } }); };
  const baris = (kode: string, ur: string, jml: number | "", sd = ""): void => { const r = aoa.length; aoa.push([kode, "", "", ur, "", "", "", "", jml, sd]); mg(r, 3, 5); };
  aoa.push([`RINCIAN KERTAS KERJA SATKER T.A. ${th}`]); mg(0, 0, 9);
  aoa.push(["KEMEN/LEMB", "", "", "(054)", "BADAN PUSAT STATISTIK"]);
  aoa.push(["UNIT ORG", "", "", "(01)", "Badan Pusat Statistik"]);
  aoa.push(["UNIT KERJA", "", "", "(690691)", String(m.satker || "BPS KABUPATEN MAYBRAT").toUpperCase()]);
  aoa.push(["ALOKASI", "", "", "Rp.", m.alokasi || total]);
  if (m.tanggal) aoa.push(["", "", "", "", `Per ${m.tanggal}`]);
  aoa.push([]);
  const h0 = aoa.length;
  aoa.push(["KODE", "", "", "PROGRAM/ KEGIATAN/ KRO/ RO/ KOMPONEN/ SUBKOMP/ DETIL", "", "", `PERHITUNGAN TAHUN ${th}`, "", "", "SD/CP"]);
  aoa.push(["", "", "", "", "", "", "VOLUME", "HARGA SATUAN", "JUMLAH BIAYA", ""]);
  aoa.push(["(1)", "", "", "(2)", "", "", "(3)", "(4)", "(5)", "(6)"]);
  merges.push({ s: { r: h0, c: 0 }, e: { r: h0 + 1, c: 2 } }, { s: { r: h0, c: 3 }, e: { r: h0 + 1, c: 5 } }, { s: { r: h0, c: 6 }, e: { r: h0, c: 8 } }, { s: { r: h0, c: 9 }, e: { r: h0 + 1, c: 9 } }, { s: { r: h0 + 2, c: 0 }, e: { r: h0 + 2, c: 2 } }, { s: { r: h0 + 2, c: 3 }, e: { r: h0 + 2, c: 5 } });
  let k0 = "", r0 = "", c0 = "", s0 = "";
  for (const a of A){
    if (a.keg !== k0){ k0 = a.keg; r0 = c0 = s0 = ""; baris(a.keg, a.kegNama, sum(x => x.keg === a.keg)); }
    if (a.ro !== r0){ r0 = a.ro; c0 = s0 = ""; baris(a.ro, a.roNama, sum(x => x.ro === a.ro)); }
    if (a.komp !== c0){ c0 = a.komp; s0 = ""; baris(a.komp, a.kompNama || "", sum(x => x.ro === a.ro && x.komp === a.komp)); }
    if (a.sub && a.sub !== s0){ s0 = a.sub; baris(a.sub, a.sub === "A" && !A.some(x => x.ro === a.ro && x.komp === a.komp && x.sub !== "A") ? "TANPA SUB KOMPONEN" : `SUB KOMPONEN ${a.sub}`, sum(x => x.ro === a.ro && x.komp === a.komp && x.sub === a.sub)); }
    baris(a.akun, a.nama, a.pagu, a.sd || "");
    for (const i of a.items){ const r = aoa.length;
      aoa.push(["", "", "", "-", i.u, "", i.v != null ? `${i.v.toFixed(1)} ${i.s || "-"}` : "", i.h ?? i.j, i.j, i.b ? "*" : ""]); mg(r, 4, 5); }
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!merges"] = merges;
  ws["!cols"] = [14, 1, 1, 3, 62, 1, 14, 16, 18, 7].map(w => ({ wch: w }));
  /* format angka ribuan untuk harga & jumlah */
  for (let r = h0 + 3; r < aoa.length; r++) for (const c of [7, 8]){ const cell = ws[XLSX.utils.encode_cell({ r, c })] as { t?: string; z?: string } | undefined; if (cell && cell.t === "n") cell.z = "#,##0"; }
  { const al = ws["E5"] as { t?: string; z?: string } | undefined; if (al && al.t === "n") al.z = "#,##0"; }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, `RKKS ${th}`);
  XLSX.writeFile(wb, `POK RKKS T.A. ${th}.xlsx`); toast(`POK T.A. ${th} diekspor (${A.length} akun).`, "ok");
}
$("#bPokXlsx").addEventListener("click", () => pokXlsx());
$("#qpok").addEventListener("input", () => renderPOK());
$("#pokPerjadin").addEventListener("change", () => renderPOK());
$("#pokDetil").addEventListener("change", () => { pokOpen.clear(); renderPOK(); });
$("#tPok").addEventListener("click", e => {
  const use = tg(e).dataset.use;
  if (use){ form.MAK.value = use; refresh(); show("form"); showSub("data"); window.scrollTo(0, 0); toast("MAK " + use + " dipakai di Surat Tugas Personal."); return; }
  const tr = tg(e).closest<HTMLInputElement>("tr.pk"); if (!tr) return;
  const k = tr.dataset.mak ?? ""; pokOpen.has(k) ? pokOpen.delete(k) : pokOpen.add(k); renderPOK();
});
/** PDF → baris teks berkolom (spasi meniru posisi x) untuk parsePOK */
let _pdfLoad: Promise<void> | null = null;
/** pdf.js (±380 KB) baru dimuat saat pertama kali membaca PDF, bukan di setiap pembukaan aplikasi */
function loadPdfJs(): Promise<void> {
  if (typeof pdfjsLib !== "undefined") return Promise.resolve();
  return _pdfLoad ||= new Promise<void>((ok, no) => { const s = document.createElement("script"); s.src = "vendor/pdf.min.js";
    s.onload = () => ok(); s.onerror = () => { _pdfLoad = null; s.remove(); no(new Error("Pembaca PDF gagal dimuat — periksa sambungan ke server")); }; document.head.append(s); });
}
async function pdfToLines(buf: Uint8Array): Promise<string[]> {
  await loadPdfJs();
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise, lines: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++){
    const tc = await (await pdf.getPage(p)).getTextContent();
    const items = tc.items.filter((i): i is PdfTextItem => "str" in i && i.str != null && i.str.trim() !== "").map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str }));
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: { y: number; items: { x: number; y: number; w: number; s: string }[] }[] = [];
    for (const it of items){ const r = rows.find(r => Math.abs(r.y - it.y) <= 2.5); if (r) r.items.push(it); else rows.push({ y: it.y, items: [it] }); }
    rows.sort((a, b) => b.y - a.y);
    const cws = items.filter(i => i.s.trim().length > 2).map(i => i.w / i.s.length).sort((a, b) => a - b);
    const cw = cws.length ? cws[Math.floor(cws.length / 2)] : 4;      // median character width on this page
    for (const r of rows){
      r.items.sort((a, b) => a.x - b.x);
      let out = "", end: number | null = null;
      for (const it of r.items){
        const col = Math.round(it.x / cw);
        if (end == null) out = " ".repeat(Math.max(0, col));
        else {
          const gap = it.x - end;
          if (gap > 1.5 * cw) out += " ".repeat(Math.max(2, col - out.length));
          else if (gap > 0.2 * cw && !/\s$/.test(out) && !/^\s/.test(it.s)) out += " ";
        }
        out += it.s; end = it.x + it.w;
      }
      lines.push(out);
    }
  }
  return lines;
}
$("#fPok").addEventListener("change", async e => {
  const f = tg(e).files?.[0]; if (!f) return;
  try{
    const ySel = $("#pokImpYear").value; if (!ySel) return toast("Pilih dulu tahun POK yang akan diimpor.");
    toast("Membaca POK…");
    let res: Pok;
    if (/\.pdf$/i.test(f.name)) res = parsePOK(await pdfToLines(new Uint8Array(await f.arrayBuffer())));
    else { const wb = XLSX.read(await f.arrayBuffer(), { type: "array" }); res = parsePOKRows(XLSX.utils.sheet_to_json<XCell[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null })); }
    if (!res.akun.length) throw new Error("tidak ada akun yang terbaca — pastikan file adalah Rincian Kertas Kerja Satker (unduhan Excel SAKTI)");
    if (res.meta.tahun && String(res.meta.tahun) !== ySel && !confirm(`File ini tertulis T.A. ${res.meta.tahun}, tetapi Anda memilih T.A. ${ySel}. Tetap simpan sebagai T.A. ${ySel}?`)) return;
    res.meta.tahun = ySel; res.meta.satker ||= pokDB.meta?.satker || "BPS KABUPATEN MAYBRAT";
    const tot = res.akun.reduce((s, a) => s + a.pagu, 0);
    const check = res.meta.alokasi ? (tot === res.meta.alokasi ? "cocok dengan alokasi" : `⚠ total Rp ${rupiah(tot)} ≠ alokasi Rp ${rupiah(res.meta.alokasi)}`) : "";
    const y = ySel; const ada = pokYearsL.includes(y), aktif = y === pokYear;
    const msg = `POK T.A. ${y} terbaca: ${res.akun.length} akun, ${res.akun.reduce((s0, a) => s0 + a.items.length, 0)} detil, total pagu Rp ${rupiah(tot)} ${check}.\nTanggal POK: ${res.meta.tanggal || "-"}\n\n`
      + (aktif ? `Ganti POK T.A. ${y} (POK aktif) dengan file ini?` : ada ? `Ganti POK T.A. ${y} yang tersimpan dengan file ini?\nPOK aktif T.A. ${pokYear} TIDAK berubah.` : `Simpan sebagai POK T.A. ${y}?\nPOK aktif T.A. ${pokYear} TIDAK berubah.`);
    if (!confirm(msg)) return;
    const oldP = pokGet(y); res._v2 = res._v3 = true;
    if (aktif){ pokDB = res; persist(); } else { pokSave(y, res); _dataVer++; }
    const nMv = typeof angRemap === "function" ? angRemap(y, oldP, res) : 0;
    if (aktif){ renderAll(); toast(`POK T.A. ${y} diperbarui.` + (nMv ? ` ${nMv} nama detil diperbaiki, isian RPD/TUP ikut dipindahkan.` : "")); }
    else { renderPOK(); toast(`POK T.A. ${y} disimpan. POK aktif tetap T.A. ${pokYear}.` + (nMv ? ` ${nMv} nama detil diperbaiki, isian RPD/TUP ikut dipindahkan.` : "")); }
    if (typeof angYear !== "undefined" && angYear === y){ _dataVer++; angRefresh(); }
  }catch(err){ console.error(err); toast("Gagal membaca POK: " + (err as Error).message); }
  finally{ tg(e).value = ""; }
});
function renderAll(): void { buildLists(); renderList(); renderPeg(); renderKam(); renderTarif(); renderKode(); renderMass(); renderPOK(); }
// migrasi: total transport tidak lagi disimpan terpisah — selalu dihitung dari baris
{ let n = 0; for (const r of records) if ("TOTAL_TRANS" in r){ delete r.TOTAL_TRANS; n++; } if (n) persist(); }
// migrasi: surat Lokal yang baris transportnya masih format lama (tanpa "hari x") dihitung ulang
{ let n = 0;
  for (const r of records){
    if (!isLokal(r) || !normChips(r._kampung).length) continue;
    const rows = [...Array(MAXTR)].map((_, i) => r["KetTransport_" + (i + 1)] || "");
    if (rows.some(k => /^Biaya Transport Lokal dari /.test(k) && !/\(\d+ hari x /.test(k))){ applyKampungToRec(r); n++; }
  }
  if (n){ persist(); setTimeout(() => toast(`${n} surat Lokal diperbarui: transport lokal sekarang dikali banyak hari.`), 600); }
}
// migrasi: transport lokal kampung berlabel Lokal pindah dari baris transport rincian ke Daftar Pengeluaran Riil (2. Uang Transport Lokal).
// Baris dipindahkan apa adanya (nilai tidak dihitung ulang); rincian khusus per anggota ikut dipindah.
{ let n = 0;
  const split = (rows: [string, unknown][]): { lok: RiilRow[]; rest: [string, unknown][] } => ({ lok: riilFilled(riilRows(rows.filter(([k]) => RIIL_LOK_RE.test(String(k ?? ""))))), rest: rows.filter(([k]) => !RIIL_LOK_RE.test(String(k ?? ""))) });
  for (const r of records){
    if (!isLokal(r) || r._riilLok) continue;
    const rows: [string, unknown][] = []; for (let i = 1; i <= MAXTR; i++) rows.push([r["KetTransport_" + i] ?? "", r["Nilai" + i] ?? ""]);
    const main = split(rows), po = (Object.values(r._perOrang || {}) as StRecord[]).filter(o => Array.isArray(o.trans));
    if (!main.lok.length && !po.some(o => split(o.trans).lok.length)) continue;
    for (const o of po){ const s = split(o.trans); o.riilLok = s.lok; o.trans = s.rest; }
    for (let i = 1; i <= MAXTR; i++){ delete r["KetTransport_" + i]; delete r["Nilai" + i]; }
    main.rest.filter(([k, v]) => k !== "" || (v !== "" && v != null)).forEach(([k, v], i) => { if (k !== "") r["KetTransport_" + (i + 1)] = k; if (v !== "" && v != null) r["Nilai" + (i + 1)] = v; });
    if (main.lok.length) r._riilLok = main.lok;
    n++;
  }
  if (n){ persist(); setTimeout(() => toast(`${n} surat Lokal diperbarui: transport lokal sekarang tercatat di Daftar Pengeluaran Riil (jumlah tidak berubah).`), 900); }
}
{ const miss = records.some(r => !r._id); if (miss){ ensureIds(); persist(); } }
// migrasi: rincian biaya dipisah dari data surat (st.records → st.records + st.rincian)
if (LS.get<unknown>("st.records", null) != null && LS.get<unknown>("st.rincian", null) == null) persist();
{ let n = 0; for (const r of records) if ("SIFAT" in r){ delete r.SIFAT; n++; } if (n) persist(); }
if (!LS.get("st.rolesInit", false) && !pegawai.some(p => (p.roles || []).length)){
  const P = pegMap(), add = (c: unknown, k: RoleCode) => { const p = P[codeOf(c)]; if (!p || isSystemPeg(p) || isMitra(p)) return; p.roles = [...new Set([...(p.roles || []), k])]; };
  for (const r of records){ add(r.No_PPK, "PPK"); add(r.No_Bend, "BEND");
    for (const f of ["KD_NAMA_KA_PLT_PLH", "KDSPPD"]){ const p = P[codeOf(r[f])]; if (p) add(r[f], /^kepala\b/i.test(String(p.jabatan || "")) ? "KEPALA" : "PLT"); } }
  for (const p of pegawai){ const rs = p.roles; if (rs) p.roles = ROLES.map(([x]) => x).filter(x => rs.includes(x)); }
  LS.set("st.rolesInit", true); persist();
}
if (!LS.get("st.batas1jt", false)){ const t = tarifDB.find(t => t.grup === RULES_GRUP && t.nama.startsWith("BATAS TRANSPORT")); if (t && num(t.nilai) === 5000000){ t.nilai = 1000000; persist(); } LS.set("st.batas1jt", true); }
// migrasi sekali: POK lama (hasil baca PDF) diganti POK Excel bawaan per tahun; isian RPD/TUP/Revisi ikut dipindah ke kunci baru
if (LS.get("st.pokXlsx", 0) < 2 && SEED.pokY){
  for (const [y, v] of Object.entries(SEED.pokY)){ const old = pokGet(y);
    if (old && old.meta?.src === "xlsx" && !(old.meta.tanggal === v.meta.tanggal && (old.meta.seed || 0) < (v.meta.seed || 0))) continue;   // POK Excel impor sendiri: biarkan
    const nw = clone(v); if (old) angRemap(y, old, nw); pokSave(y, nw); if (y === pokYear) pokDB = pokGet(y) || pokDB; }
  LS.set("st.pokXlsx", 2); _use = null; _kIdx = null; _dataVer++;
}
renderAll(); tplInfo(); renderTplLain(); renderXtpl(); newForm();
{ const h0 = location.hash.slice(1); show($(`nav button[data-v="${h0}"]`) && h0 !== "form" ? h0 : "home"); }
window.addEventListener("popstate", () => { const v = location.hash.slice(1) || "home"; if (!$(`nav button[data-v="${v}"]`)) return; _navPop = true; try{ show(v); } finally{ _navPop = false; } });
$("#toast").addEventListener("click", () => $("#toast").classList.remove("on"));
$("#toTop").onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
window.addEventListener("scroll", debounce(() => $("#toTop").classList.toggle("on", window.scrollY > 700), 80), { passive: true });
fillCommon(Object.keys(massCommon).length ? massCommon : commonFrom(defaults()));
_mY = yrOf(mIn("TGL_TERBIT_ST").value);
for (const k of ["No_PPK","KD_NAMA_KA_PLT_PLH","KDSPPD"]){ const e = mIn(k); if (e && e.value){ const c = resolvePeg(e.value); if (c) e.value = pegLabel(c); } }
massRows.forEach(r => { if (/^\d+\s*—/.test(r.peg || "")){ const c = resolvePeg(r.peg); if (c) r.peg = pegLabel(c); } });
updateMassInfo();
window.__app = { compute, buildDocx, buildMerged, records: () => records, fillForm, readForm, massRecords };

/* ---------- tanpa geser mendatar: tabel yang kolom px-nya melebihi wadah → lebar kolom diubah ke persen ----------
   Lebar asli disimpan di data-wpx; saat wadah melebar lagi lebar px dikembalikan. Kolom tanpa lebar dijatah min. 140 px. */
function fitTables(): void {
  for (const t of $$<HTMLTableElement>("main .view.on table, dialog[open]:not(#dPrev) table")){
    const host = t.parentElement; if (!host || t.closest("#prevDoc")) continue;
    const head = [...t.querySelectorAll<HTMLTableRowElement>("thead tr, tr")].find(tr => [...tr.cells].every(c => c.colSpan === 1)); if (!head) continue;
    const cells = [...head.cells], px = cells.map(c => { if (c.dataset.wpx == null && /px$/.test(c.style.width)) c.dataset.wpx = String(parseFloat(c.style.width)); return c.dataset.wpx != null ? +c.dataset.wpx : -1; });
    if (!px.some(x => x > 0)) continue;
    const avail = host.clientWidth, autoN = px.filter(x => x < 0).length, need = px.filter(x => x > 0).reduce((a, b) => a + b, 0) + autoN * 140;
    cells.forEach((c, i) => { if (px[i] > 0) c.style.width = need > avail ? (px[i] / need * 100).toFixed(2) + "%" : px[i] + "px"; });
  }
}
const fitTablesSoon = debounce(fitTables, 60);
new MutationObserver(fitTablesSoon).observe(document.body, { childList: true, subtree: true });
addEventListener("resize", fitTablesSoon);
