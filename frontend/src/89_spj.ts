/* ================= ARSIP › PEMERIKSAAN SPJ =================
   Dicatat per surat tugas × petugas (tidak dikelompokkan per kegiatan), terbaru di atas:
   Nama Petugas · No & Tgl surat tugas · daftar SIM & motor (Pergi, Pulang, + SIM tambahan bila lebih dari 2: nama di SIM, masa berlaku SIM,
   no plat, masa berlaku STNK) · Kuitansi (jumlah lembar) · Foto pemutakhiran vs pendataan · Keterangan · Selesai.
   Baris ditambah dari Surat Tugas (pemilih ST bersama, data-stpk="spj") atau diimpor dari berkas Excel lembar kerja lama.
   Pemeriksaan otomatis: SIM / STNK habis berlaku sebelum tanggal berangkat; nama di SIM yang sama dipakai orang lain pada rentang
   surat tugas yang bertumpang-tindih — dibandingkan dengan SELURUH baris (semua kegiatan).
   Disimpan di st.spj (hak menu "spj"; akun yang belum diatur mewarisi hak Catat TUP). */
interface SpjSim { nama: string; exp: string; plat: string; stnk: string }
interface SpjRow {
  id: string; kg?: string; rid?: string; c?: string; nama: string; nost: string; tgl: string;
  sims: SpjSim[]; kuit: number | ""; foto: boolean; ket: string; ok: boolean;
  /** waktu tombol Simpan ditekan (ISO); pasangan SIM–plat baris tersimpan menjadi acuan pemeriksaan pasangan */ simpan?: string;
}
/** baris versi lama (kolom SIM pergi / pulang terpisah) */
interface SpjRowLama { simP?: string; simPx?: string; platP?: string; stnkPx?: string; simQ?: string; simQx?: string; platQ?: string; stnkQx?: string }
const SPJ_KEY = "st.spj";
const spjSimKosong = (): SpjSim => ({ nama: "", exp: "", plat: "", stnk: "" });
function spjMigrate(L: (SpjRow & SpjRowLama)[]): SpjRow[] {
  return L.map(r => { if (Array.isArray(r.sims)) return r;
    const o = { ...r, sims: [{ nama: r.simP || "", exp: r.simPx || "", plat: r.platP || "", stnk: r.stnkPx || "" }, { nama: r.simQ || "", exp: r.simQx || "", plat: r.platQ || "", stnk: r.stnkQx || "" }] };
    for (const k of ["simP", "simPx", "platP", "stnkPx", "simQ", "simQx", "platQ", "stnkQx"] as const) delete o[k];
    return o as SpjRow; });
}
/** kelompok surat tugas tersimpan yang sedang dibuka lagi (yang lain: tersimpan = tertutup, cukup baris surat tugasnya) */
const spjBuka = new Set<string>();
/** tahun yang ditampilkan (dropdown); kosong = tahun komputer — dikembalikan ke tahun komputer setiap menu dibuka */
let spjTh = "";
/** no surat tugas ringkas: bagian depan + tahun, mis. B-556/BPS/ST/9204/VS.300/2026 → B-556/2026 */
const spjNoPendek = (no: string): string => { const p = String(no || "").split("/").map(x => x.trim()).filter(Boolean); return p.length >= 3 && /^(19|20)\d\d$/.test(p[p.length - 1]) ? `${p[0]}/${p[p.length - 1]}` : String(no || ""); };
/** tahun surat tugas: Surat Tugas tertaut → tanggal dd/mm/yyyy → tahun di akhir nomor; "" bila tidak diketahui */
function spjTahun(r: SpjRow): string {
  const rec = r.rid ? records.find(x => x._id === r.rid) : undefined, y = rec ? stYear(rec) : null; if (y) return String(y);
  const m = String(r.tgl || "").match(/\b((?:19|20)\d\d)\b/) || String(r.nost || "").match(/\/((?:19|20)\d\d)\s*$/); return m ? m[1] : "";
}
let spjDB: SpjRow[] = spjMigrate(LS.get<(SpjRow & SpjRowLama)[]>(SPJ_KEY, [])), spjQ = "", spjBelum = false;
const spjSave = debounce(() => { LS.set(SPJ_KEY, spjDB); }, 300);
/** label SIM: 1 = Pergi, 2 = Pulang, berikutnya SIM tambahan */
const spjSimLbl = (i: number): string => i === 0 ? "Pergi" : i === 1 ? "Pulang" : `SIM ${i + 1}`;
/** "YYYY-MM" → "MM/YYYY" (tampilan & Excel) */
const spjBln = (v: string): string => { const m = String(v || "").match(/^(\d{4})-(\d{2})$/); return m ? `${m[2]}/${m[1]}` : String(v || ""); };
/** rentang surat tugas [berangkat, kembali]: dari Surat Tugas tertaut, atau tanggal dd/mm/yyyy hasil impor; null bila tidak diketahui */
function spjRentang(r: SpjRow): [Date, Date] | null {
  const rec = r.rid ? records.find(x => x._id === r.rid) : undefined;
  if (rec){ const a = parseTgl(rec.TGL_PERGI); if (a) return [a, parseTgl(rec.TGL_PULANG) || a]; }
  const m = String(r.tgl || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m){ const d = new Date(+m[3], +m[2] - 1, +m[1]); return [d, d]; }
  return null;
}
/** masa berlaku "YYYY-MM" habis sebelum hari berangkat? (berlaku sampai akhir bulan itu) */
function spjExpired(v: string, d: Date | null): boolean {
  const m = String(v || "").match(/^(\d{4})-(\d{2})$/); if (!m || !d) return false;
  return new Date(+m[1], +m[2], 0, 23, 59) < d;
}
const spjNorm = (s: string): string => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const spjFmt = (d: Date): string => `${d.getDate()} ${BLN_S[d.getMonth()]} ${d.getFullYear()}`;
/* ---------- pemeriksaan SIM / plat ----------
   1. Rentang: nama di SIM atau no plat yang sama tidak boleh dipakai ORANG LAIN pada rentang surat tugas yang bertumpang-tindih
      untuk perjalanan yang sama jenisnya (pergi ↔ pergi, pulang ↔ pulang, tambahan ↔ tambahan). Satu orang boleh memakai SIM/plat yang sama
      untuk pergi & pulang, dan SIM/plat pergi petugas A boleh sama dengan SIM/plat pulang petugas B.
   2. Pasangan: begitu pasangan SIM–plat tersimpan (tombol Simpan), SIM itu tidak boleh dipakai dengan plat lain dan plat itu tidak boleh
      dipakai dengan SIM lain — di baris mana pun. */
const spjJenis = (i: number): string => i === 0 ? "pergi" : i === 1 ? "pulang" : "tambahan";
interface SpjPakai { r: SpjRow; i: number; s: SpjSim }
let _spjIdx: { sim: Map<string, SpjPakai[]>; plat: Map<string, SpjPakai[]>; ps: Map<string, SpjPakai[]>; pp: Map<string, SpjPakai[]> } | null = null;
function spjIdx(): NonNullable<typeof _spjIdx> {
  if (_spjIdx) return _spjIdx;
  const o = { sim: new Map<string, SpjPakai[]>(), plat: new Map<string, SpjPakai[]>(), ps: new Map<string, SpjPakai[]>(), pp: new Map<string, SpjPakai[]>() };
  const add = (m: Map<string, SpjPakai[]>, k: string, p: SpjPakai) => { if (!k) return; const L = m.get(k); if (L) L.push(p); else m.set(k, [p]); };
  for (const r of spjDB) r.sims.forEach((s, i) => { const p = { r, i, s }, n = spjNorm(s.nama), pl = spjNorm(s.plat);
    add(o.sim, n, p); add(o.plat, pl, p);
    if (r.simpan && n && pl){ add(o.ps, n, p); add(o.pp, pl, p); } });   // pasangan acuan: hanya dari baris tersimpan
  /* acuan = pasangan yang PALING DULU disimpan (pasangan salah yang disimpan belakangan tidak menjadi acuan) */
  const urut = new Map(spjDB.map((r, i) => [r, i])), lama = (a: SpjPakai, b: SpjPakai) => String(a.r.simpan).localeCompare(String(b.r.simpan)) || (urut.get(b.r)! - urut.get(a.r)!) || a.i - b.i;
  for (const m of [o.ps, o.pp]) for (const L of m.values()) L.sort(lama);
  return (_spjIdx = o);
}
/** dua baris pada rentang surat tugas yang sama / bertumpang-tindih (rentang tak diketahui → dianggap sama bila no surat tugasnya sama) */
function spjTumpang(a: SpjRow, b: SpjRow): boolean {
  const ra = spjRentang(a), rb = spjRentang(b);
  if (ra && rb) return ra[0] <= rb[1] && rb[0] <= ra[1];
  return !!a.nost && spjNorm(a.nost) === spjNorm(b.nost);
}
const spjSiapa = (p: SpjPakai): string => { const rl = spjRentang(p.r); return `${p.r.nama || "petugas lain"} (${spjJenis(p.i)}, ST ${spjNoPendek(p.r.nost) || "-"}${rl ? ", " + spjFmt(rl[0]) + (+rl[1] !== +rl[0] ? " – " + spjFmt(rl[1]) : "") : p.r.tgl ? ", " + p.r.tgl : ""})`; };
/** catatan pemeriksaan otomatis per baris; bad = isian yang merah ("indeks:kolom") */
function spjCek(r: SpjRow): { msg: string[]; bad: Set<string> } {
  const msg: string[] = [], bad = new Set<string>(), rg = spjRentang(r), d = rg ? rg[0] : null, X = spjIdx(), orang = spjNorm(r.nama);
  r.sims.forEach((s, i) => { const lb = spjJenis(i), n = spjNorm(s.nama), pl = spjNorm(s.plat);
    if (spjExpired(s.exp, d)){ msg.push(`SIM ${lb} sudah habis berlaku saat berangkat`); bad.add(i + ":exp"); }
    if (spjExpired(s.stnk, d)){ msg.push(`STNK motor ${lb} sudah habis berlaku saat berangkat`); bad.add(i + ":stnk"); }
    const bentrok = (L: SpjPakai[] | undefined) => (L || []).find(p => p.r !== r && spjNorm(p.r.nama) !== orang && spjJenis(p.i) === lb && spjTumpang(r, p.r));
    const bs = n ? bentrok(X.sim.get(n)) : undefined; if (bs){ msg.push(`SIM ${lb} "${s.nama}" juga dipakai ${spjSiapa(bs)} pada rentang surat tugas yang sama`); bad.add(i + ":nama"); }
    const bp = pl ? bentrok(X.plat.get(pl)) : undefined; if (bp){ msg.push(`Plat ${lb} ${s.plat} juga dipakai ${spjSiapa(bp)} pada rentang surat tugas yang sama`); bad.add(i + ":plat"); }
    if (n && pl){
      const ref = (L: SpjPakai[] | undefined) => { const f = L?.[0]; return f && !(f.r === r && f.i === i) ? f : undefined; };   // isian ini sendiri acuannya → aman
      const a0 = ref(X.ps.get(n)), a = a0 && spjNorm(a0.s.plat) !== pl ? a0 : undefined;
      if (a){ msg.push(`SIM "${s.nama}" sudah tersimpan berpasangan dengan plat ${a.s.plat}, bukan ${s.plat} — dipakai ${spjSiapa(a)}`); bad.add(i + ":nama"); bad.add(i + ":plat"); }
      const b0 = ref(X.pp.get(pl)), b2 = b0 && spjNorm(b0.s.nama) !== n ? b0 : undefined;
      if (b2){ msg.push(`Plat ${s.plat} sudah tersimpan berpasangan dengan SIM "${b2.s.nama}", bukan "${s.nama}" — dipakai ${spjSiapa(b2)}`); bad.add(i + ":nama"); bad.add(i + ":plat"); }
    }
  });
  return { msg, bad };
}
/* ---------- tambah dari Surat Tugas: satu baris per pelaksana (yang belum ada), di urutan teratas ---------- */
function spjAddFromSt(rec: StRecord): void {
  if (!canWrite("spj")) return toast("Anda tidak punya hak mengubah Pemeriksaan SPJ.", "warn");
  const F = computeC(rec), P = pegMap(), baru: SpjRow[] = [];
  for (const c of teamOf(rec, P).codes){
    if (spjDB.some(x => x.rid === rec._id && x.c === c)) continue;
    baru.push({ id: newId(), rid: rec._id, c, nama: String(P[c]?.nama || c).split(",")[0], nost: String(F.NOMOR_ST || ""), tgl: String(F.TGL_PERGI || "") + (F.TGL_PULANG && F.TGL_PULANG !== F.TGL_PERGI ? " – " + F.TGL_PULANG : ""),
      sims: [spjSimKosong(), spjSimKosong()], kuit: "", foto: false, ket: "", ok: false });
  }
  if (!baru.length) return toast("Semua pelaksana surat tugas ini sudah ada di Pemeriksaan SPJ.", "info");
  spjDB.unshift(...baru); spjTh = spjTahun(baru[0]) || spjTh; LS.set(SPJ_KEY, spjDB); renderSpj(); toast(`${baru.length} petugas dari ${spjNoPendek(String(F.NOMOR_ST))} ditambahkan.`, "ok");
}
const spjAdaSt = (rec: StRecord): number => spjDB.filter(x => x.rid === rec._id).length;
/* ---------- tampilan ---------- */
function spjInp(f: string, v: string, ph: string, bln = false, bad = false, i = -1): string {
  return `<input type="text" data-sf="${f}"${i >= 0 ? ` data-si="${i}"` : ""}${bln ? ' data-bln="1" inputmode="numeric" maxlength="7"' : ""} value="${esc(bln ? spjBln(v) : v)}" placeholder="${esc(bln ? "bln/thn" : ph)}" aria-label="${esc(ph)}" title="${esc(ph)}${bln ? " (bulan/tahun, mis. 11/2027)" : ""}"${bad ? ' class="bad-in"' : ""} autocomplete="off">`;
}
function spjSimsHtml(r: SpjRow, bad: Set<string>, ro: boolean): string {
  return `<div class="spj-sims">${r.sims.map((s, i) => `<div class="spj-sim" data-si="${i}"><div class="spj-sl">${spjSimLbl(i)}${i >= 2 && !ro ? ` <button type="button" class="lnk" data-spjsimdel="${i}" title="Hapus SIM ${i + 1}" aria-label="Hapus SIM ${i + 1}">×</button>` : ""}</div>
      <div class="spj-two spj-x">${spjInp("nama", s.nama, "Nama di SIM", false, bad.has(i + ":nama"), i)}${spjInp("exp", s.exp, "Masa berlaku SIM", true, bad.has(i + ":exp"), i)}</div>
      <div class="spj-two spj-x">${spjInp("plat", s.plat, "No plat, mis. PB2889H", false, bad.has(i + ":plat"), i)}${spjInp("stnk", s.stnk, "Masa berlaku STNK", true, bad.has(i + ":stnk"), i)}</div></div>`).join("")}</div>
    ${ro ? "" : `<button type="button" class="btn sm spj-addsim" data-spjsimadd title="Tambah SIM & motor lain (bila lebih dari 2)">+ Tambah SIM</button>`}`;
}
/** kunci kelompok surat tugas: Surat Tugas tertaut, atau (hasil impor) kegiatan + no + tgl surat tugas */
const spjGrp = (r: SpjRow): string => r.rid ? "st:" + r.rid : `imp:${r.kg || ""}|${r.nost}|${r.tgl}`;
/** rekap identitas surat tugas (tidak bisa diubah): dari Surat Tugas tertaut bila ada, selain itu nilai tersimpan / hasil impor */
function spjStInfo(r: SpjRow): { no: string; tgl: string; maksud: string; kol: boolean } {
  const rec = r.rid ? records.find(x => x._id === r.rid) : undefined;
  if (rec){ const F = computeC(rec); return { no: String(F.NOMOR_ST || r.nost), tgl: String(F.TGL_PERGI || "") + (F.TGL_PULANG && F.TGL_PULANG !== F.TGL_PERGI ? " – " + F.TGL_PULANG : ""), maksud: String(F.MAKSUD__TUJUAN || ""), kol: lapIsKol(rec) }; }
  return { no: r.nost, tgl: r.tgl, maksud: r.kg ? `Kegiatan: ${r.kg}` : "", kol: false };
}
function renderSpj(): void {
  renderStPick("spj"); _spjIdx = null;
  const ts = spjQ.toLowerCase().split(/\s+/).filter(Boolean), ro = !canWrite("spj");
  /* satu kelompok per surat tugas (urutan kemunculan pertama; yang baru ditambahkan di atas) — ST Terlampir: semua anggotanya di bawah satu baris surat tugas */
  const G = new Map<string, SpjRow[]>(); for (const r of spjDB){ const k = spjGrp(r), L = G.get(k); if (L) L.push(r); else G.set(k, [r]); }
  /* dropdown tahun: tahun komputer + tahun yang ada di data; tahun lain disembunyikan */
  const thSkr = String(new Date().getFullYear()); if (!spjTh) spjTh = thSkr;
  const ths = [...new Set([thSkr, ...spjDB.map(r => spjTahun(r) || "-")])].sort((a, b) => b.localeCompare(a));
  $("#spjYear").innerHTML = ths.map(y => `<option value="${y}" ${y === spjTh ? "selected" : ""}>${y === "-" ? "Tanpa tahun" : "Tahun " + y}${y === thSkr ? " (sekarang)" : ""} · ${spjDB.filter(r => (spjTahun(r) || "-") === y).length}</option>`).join("");
  const cocok = (r: SpjRow, st: ReturnType<typeof spjStInfo>) => (spjTahun(r) || "-") === spjTh && (!spjBelum || !r.ok) && ts.every(t => [r.nama, st.no, st.tgl, st.maksud, r.ket, r.kg || "", ...r.sims.flatMap(x => [x.nama, x.plat])].join(" ").toLowerCase().includes(t));
  let html = "";
  for (const [k, rows] of G){ const st = spjStInfo(rows[0]), vis = rows.filter(r => cocok(r, st)); if (!vis.length) continue; const sel = rows.filter(r => r.ok).length;
    const simpan = rows.every(r => r.simpan) ? rows.map(r => r.simpan!).sort().pop()! : "", tutup = !!simpan && !spjBuka.has(k) && !ts.length, nEr = rows.reduce((t, r) => t + spjCek(r).msg.length, 0);
    html += `<tr class="spj-st${sel === rows.length ? " spj-ok" : ""}${tutup ? " spj-tutup" : ""}" data-sgrp="${esc(k)}"><td colspan="4"><b title="${esc(st.no)}">${esc(spjNoPendek(st.no) || "(tanpa nomor)")}</b>${st.tgl ? ` · ${esc(st.tgl)}` : ""}${st.maksud ? `<div class="lsub">${esc(st.maksud)}</div>` : ""}</td>
      <td colspan="3"><div class="spj-stt">${st.kol || rows.length > 1 ? `<span class="tag">Terlampir · ${rows.length} petugas</span>` : `<span class="tag">Personal</span>`}<span class="tag${sel === rows.length ? " ok" : ""}">${sel}/${rows.length} selesai</span>${nEr ? `<span class="tag warn" title="Lihat Keterangan tiap petugas">⚠ ${nEr} eror</span>` : ""}${simpan ? `<span class="tag ok" title="Disimpan ${esc(new Date(simpan).toLocaleString("id-ID"))}">tersimpan</span>` : ""}
        ${simpan ? `<button type="button" class="btn sm" data-spjtog aria-expanded="${!tutup}">${tutup ? "Buka" : "Tutup"}</button>` : ""}${ro ? "" : `<button type="button" class="btn sm pri" data-spjsave title="Simpan pemeriksaan surat tugas ini — tetap bisa disimpan walau ada eror; eror ditulis ke Keterangan">${fi("disk")} Simpan</button>`}${ro ? "" : `<button type="button" class="ib del" data-spjgdel title="Hapus pemeriksaan surat tugas ini (${rows.length} petugas)">${fi("trash")}</button>`}</div></td></tr>`;
    if (tutup) continue;   // tersimpan → tertutup, hemat tempat
    html += vis.map(r => { const ck = spjCek(r);
      return `<tr class="items spj-pt${r.ok ? " spj-ok" : ""}" data-sid="${esc(r.id)}">
      <td data-l="Petugas"><div class="spj-nm">${esc(r.nama || "(tanpa nama)")}</div></td>
      <td data-l="SIM & motor">${spjSimsHtml(r, ck.bad, ro)}</td>
      <td data-l="Kuitansi"><input type="number" min="0" step="1" data-sf="kuit" value="${esc(String(r.kuit))}" aria-label="Jumlah kuitansi" title="Jumlah kuitansi"></td>
      <td class="spj-c" data-l="Foto"><input type="checkbox" data-sf="foto" ${r.foto ? "checked" : ""} aria-label="Foto pemutakhiran vs pendataan sudah sesuai" title="Foto pemutakhiran vs pendataan sudah sesuai"></td>
      <td data-l="Keterangan"><textarea class="wrapin" rows="2" data-sf="ket" placeholder="Catatan pemeriksaan" aria-label="Keterangan">${esc(r.ket)}</textarea>${ck.msg.length ? `<div class="spj-cek">${ck.msg.map(x => `<div>⚠ ${esc(x)}</div>`).join("")}</div>` : ""}</td>
      <td class="spj-c" data-l="Selesai"><input type="checkbox" data-sf="ok" ${r.ok ? "checked" : ""}${ck.msg.length && !r.ok ? ` disabled title="Belum bisa selesai — masih ada ${ck.msg.length} eror (lihat Keterangan)"` : ` title="Selesai diperiksa"`} aria-label="Selesai diperiksa">${ck.msg.length && !r.ok ? `<div class="spj-lock">masih eror</div>` : ""}</td>
      <td>${ro || rows.length < 2 ? "" : `<button type="button" class="ib del" data-spjdel title="Hapus petugas ini dari pemeriksaan">${fi("trash")}</button>`}</td></tr>`; }).join("");
  }
  $("#spjTbl tbody").innerHTML = html
    || `<tr><td colspan="7" class="muted" style="text-align:center;padding:22px">${spjDB.length ? "Tidak ada baris yang cocok." : "Belum ada data — cari surat tugas di atas lalu klik <b>Tambah</b>, atau impor berkas Excel lembar kerja lama."}</td></tr>`;
  const D = spjDB.filter(r => (spjTahun(r) || "-") === spjTh), sel = D.filter(x => x.ok).length, masalah = D.filter(x => spjCek(x).msg.length).length;
  $("#spjInfo").innerHTML = D.length ? `${new Set(D.map(spjGrp)).size} surat tugas · ${D.length} petugas · <b>${sel}</b> selesai${masalah ? ` · <span class="bad">${masalah} perlu dicek</span>` : ""}` : "";
}
/* ---------- impor dari berkas Excel lembar kerja (kepala baris "No surtug"; nama sheet disimpan sebagai keterangan kegiatan) ---------- */
const spjXBln = (v: unknown): string => {
  if (typeof v === "number" && v > 20000){ const d = new Date(Math.round((v - 25569) * 864e5)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; }
  const s = String(v ?? "").trim(), m = s.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{4})$/); if (m) return `${m[2]}-${m[1].padStart(2, "0")}`;
  const y = s.match(/^(\d{4})$/); return y ? `${y[1]}-12` : s;
};
const spjXTgl = (v: unknown): string => {
  if (typeof v === "number" && v > 20000){ const d = new Date(Math.round((v - 25569) * 864e5)); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`; }
  return String(v ?? "").trim();
};
const spjYa = (v: unknown): boolean => /^(v|ok|selesai|ya|sudah|✓|✔|x|true|1)$/i.test(String(v ?? "").trim());
async function spjImport(f: File): Promise<void> {
  const wb = XLSX.read(await f.arrayBuffer(), { type: "array" }); let n = 0, lewat = 0, tamb = 0; const baru: SpjRow[] = [];
  for (const sn of wb.SheetNames){
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, raw: true, blankrows: false }) as unknown[][];
    const h = rows.findIndex(r => /no\s*surtug|no\s*surat/i.test(String(r?.[1] ?? ""))); if (h < 0) continue;
    const kg = sn.trim().slice(0, 80); let prev: SpjRow | null = null;
    for (const r of rows.slice(h + 1)){
      const S = (i: number): string => String(r?.[i] ?? "").trim();
      const sims = [{ nama: S(3), exp: spjXBln(r[4]), plat: S(5), stnk: spjXBln(r[6]) }, { nama: S(7), exp: spjXBln(r[8]), plat: S(9), stnk: spjXBln(r[10]) }];
      /* baris tanpa nama & no surat tetapi berisi SIM = ojek tambahan untuk perjalanan di baris sebelumnya */
      if (!S(0) && !S(1)){ const ada = sims.filter(s => s.nama || s.plat); if (prev && ada.length){ prev.sims.push(...ada); tamb += ada.length; } continue; }
      const row: SpjRow = { id: newId(), kg, nama: S(0), nost: S(1).replace(/\.0$/, ""), tgl: spjXTgl(r[2]), sims, kuit: S(11) === "" ? "" : num(r[11]), foto: spjYa(r[12]), ket: S(13), ok: spjYa(r[14]) || spjYa(r[15]) };
      if ([...spjDB, ...baru].some(x => x.kg === kg && spjNorm(x.nama) === spjNorm(row.nama) && x.nost === row.nost && spjNorm(x.sims[0]?.nama) === spjNorm(row.sims[0].nama))){ lewat++; prev = null; continue; }
      baru.push(row); prev = row; n++;
    }
  }
  if (!n && !lewat) return toast("Tidak ada lembar berformat Pemeriksaan SPJ (kolom B: \"No surtug\") di berkas ini.", "warn");
  spjDB.push(...baru); LS.set(SPJ_KEY, spjDB); renderSpj();
  toast(`${n} baris diimpor${tamb ? ` · ${tamb} SIM tambahan digabung ke baris sebelumnya` : ""}${lewat ? ` · ${lewat} baris sudah ada (dilewati)` : ""}.`, "ok");
}
/* ---------- ekspor: satu sheet, kolom mengikuti lembar kerja (Pergi, Pulang) + SIM tambahan ---------- */
function spjExport(): void {
  if (!spjDB.length) return toast("Belum ada data Pemeriksaan SPJ.", "warn"); _spjIdx = null;
  const sim = (r: SpjRow, i: number) => { const s = r.sims[i] || spjSimKosong(); return [s.nama, spjBln(s.exp), s.plat, spjBln(s.stnk)]; };
  const aoa: unknown[][] = [["Nama Petugas", "No surtug", "tg surtug", "Nama Sim Pergi", "Exp Bulan/Tahun Sim Pergi", "No Plat Motor Pergi", "Exp Bulan/Tahun STNK Motor Pergi", "Nama Sim Pulang", "Exp Bulan/Tahun Sim Pulang", "No Plat Motor Pulang", "Exp Bulan/Tahun STNK Motor Pulang", "SIM tambahan", "Kuitansi", "FOTO Pemutakhiran vs Pendataan", "Keterangan", "Status", "Hasil pemeriksaan otomatis", "Kegiatan (impor)"],
    ...spjDB.map(r => [r.nama, r.nost, r.tgl, ...sim(r, 0), ...sim(r, 1), r.sims.slice(2).filter(s => s.nama || s.plat).map((s, i) => `SIM ${i + 3}: ${s.nama} (${spjBln(s.exp)}), ${s.plat} (${spjBln(s.stnk)})`).join("; "),
      r.kuit, r.foto ? "V" : "", r.ket, r.ok ? "SELESAI" : "", spjCek(r).msg.join("; "), r.kg || ""])];
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = [26, 12, 16, 22, 12, 14, 12, 22, 12, 14, 12, 40, 9, 12, 40, 10, 60, 22].map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Pemeriksaan SPJ");
  XLSX.writeFile(wb, `Pemeriksaan SPJ (${spjDB.length} baris).xlsx`); toast("Pemeriksaan SPJ diekspor.", "ok");
}
/* ---------- kejadian ---------- */
const spjRowOf = (el: Element): SpjRow | undefined => { const id = el.closest<HTMLElement>("tr[data-sid]")?.dataset.sid; return id ? spjDB.find(x => x.id === id) : undefined; };
/** tulis nilai isian ke baris (SIM: data-si = indeks SIM) */
function spjSet(r: SpjRow, el: HTMLInputElement, akhir: boolean): void {
  const f = el.dataset.sf || "", si = el.dataset.si;
  if (si != null){ const s = r.sims[+si]; if (!s) return;
    const v = el.dataset.bln ? (akhir ? spjXBln(el.value.trim()) : null) : f === "plat" && akhir ? el.value.toUpperCase().replace(/[^0-9A-Z]/g, "") : el.value;   // no plat ditulis rapat, mis. PB2889H
    if (v != null) (s as unknown as Record<string, string>)[f] = v; return; }
  if (f === "foto" || f === "ok") r[f] = el.checked; else if (f === "kuit") r.kuit = el.value === "" ? "" : num(el.value);
  else if (f === "ket") r.ket = el.value;   // nama, no & tgl surat tugas hanya rekap (tidak bisa diubah)
}
$("#spjTbl").addEventListener("input", e => { const el = tg(e) as HTMLInputElement, r = spjRowOf(el); if (!r || !el.dataset.sf || el.type === "checkbox") return; spjSet(r, el, false); spjSave(); });
$("#spjTbl").addEventListener("change", e => { const el = tg(e) as HTMLInputElement, r = spjRowOf(el); if (!r || !el.dataset.sf) return;
  /* centang Selesai hanya bila tidak ada eror lagi */
  if (el.dataset.sf === "ok" && el.checked){ _spjIdx = null; const n = spjCek(r).msg.length; if (n){ el.checked = false; toast(`Belum bisa ditandai selesai — masih ada ${n} eror. Perbaiki SIM/plat/masa berlaku dulu.`, "warn"); return; } }
  spjSet(r, el, true);
  LS.set(SPJ_KEY, spjDB); if (el.dataset.sf !== "ket" && el.dataset.sf !== "kuit" && el.dataset.sf !== "foto") renderSpj(); });
$("#spjTbl").addEventListener("click", e => { const t = tg(e), r = spjRowOf(t); if (!r) return;
  if (t.closest("[data-spjsimadd]")){ r.sims.push(spjSimKosong()); LS.set(SPJ_KEY, spjDB); renderSpj();
    document.querySelector<HTMLInputElement>(`#spjTbl tr[data-sid="${r.id}"] .spj-sim[data-si="${r.sims.length - 1}"] [data-sf="nama"]`)?.focus(); return; }
  const sd = t.closest<HTMLElement>("[data-spjsimdel]")?.dataset.spjsimdel; if (sd != null){ r.sims.splice(+sd, 1); LS.set(SPJ_KEY, spjDB); renderSpj(); return; }
  if (!t.closest("[data-spjdel]")) return;
  spjDB = spjDB.filter(x => x !== r); LS.set(SPJ_KEY, spjDB); renderSpj(); toast(`${r.nama || "(tanpa nama)"} dihapus dari pemeriksaan.`); });
/* Simpan satu surat tugas: tetap tersimpan walau ada eror — eror ditulis ke Keterangan ("⚠ … — harus ganti SIM/plat"), lalu daftar petugasnya ditutup */
const SPJ_AUTO = /^⚠ /;
function spjSimpan(k: string): void {
  if (!canWrite("spj")) return toast("Anda tidak punya hak mengubah Pemeriksaan SPJ.", "warn");
  const L = spjDB.filter(x => spjGrp(x) === k); if (!L.length) return; const now = new Date().toISOString(); let nEr = 0;
  for (const r of L) r.simpan = now; _spjIdx = null;
  for (const r of L){ const ck = spjCek(r).msg; nEr += ck.length;
    const tulis = String(r.ket || "").split("\n").filter(x => !SPJ_AUTO.test(x.trim()));   // eror otomatis lama diganti yang baru; catatan sendiri tetap
    while (tulis.length && !tulis[tulis.length - 1].trim()) tulis.pop();
    r.ket = [...tulis, ...ck.map(m => `⚠ ${m} — harus ganti ${/STNK/.test(m) ? "STNK/motor" : /^SIM .*habis/.test(m) ? "SIM" : "SIM/plat"}`)].join("\n"); }
  spjBuka.delete(k); LS.set(SPJ_KEY, spjDB); renderSpj();
  toast(nEr ? `Tersimpan dengan ${nEr} eror — sudah ditulis ke Keterangan.` : `Pemeriksaan ${L.length} petugas tersimpan.`, nEr ? "warn" : "ok");
}
$("#spjTbl").addEventListener("click", e => { const t = tg(e), tr = t.closest<HTMLElement>("tr[data-sgrp]"), k = tr?.dataset.sgrp; if (!k) return;
  if (t.closest("[data-spjsave]")) return spjSimpan(k);
  if (t.closest("[data-spjtog]") || (tr!.classList.contains("spj-tutup") && !t.closest("button"))){ spjBuka.has(k) ? spjBuka.delete(k) : spjBuka.add(k); renderSpj(); } });
/* hapus seluruh pemeriksaan satu surat tugas (semua petugasnya) */
$("#spjTbl").addEventListener("click", e => { const b = tg(e).closest<HTMLElement>("[data-spjgdel]"), k = b?.closest<HTMLElement>("tr[data-sgrp]")?.dataset.sgrp; if (!k) return;
  const L = spjDB.filter(x => spjGrp(x) === k); if (!L.length || !confirm(`Hapus pemeriksaan SPJ surat tugas ${spjStInfo(L[0]).no || ""} (${L.length} petugas)?`)) return;
  spjDB = spjDB.filter(x => spjGrp(x) !== k); LS.set(SPJ_KEY, spjDB); renderSpj(); toast(`Pemeriksaan ${L.length} petugas dihapus.`); });
$("#spjQ").addEventListener("input", debounce(() => { spjQ = $<HTMLInputElement>("#spjQ").value; renderSpj(); }, 150));
$("#spjYear").addEventListener("change", e => { spjTh = tg(e).value; renderSpj(); });
$("#spjBelum").addEventListener("change", e => { spjBelum = (tg(e) as HTMLInputElement).checked; renderSpj(); });
$("#spjExp").addEventListener("click", () => spjExport());
$("#spjImpF").addEventListener("change", async e => { const i = tg(e) as HTMLInputElement, f = i.files?.[0]; i.value = ""; if (!f) return;
  if (!canWrite("spj")) return toast("Anda tidak punya hak mengubah Pemeriksaan SPJ.", "warn");
  try{ await spjImport(f); }catch(x){ toast("Gagal membaca berkas: " + (x as Error).message, "err"); } });
