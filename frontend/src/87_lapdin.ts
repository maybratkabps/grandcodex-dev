/* ================= LAPORAN PERJALANAN DINAS =================
   Satu laporan per pelaksana per surat tugas. Isian kepala diambil dari surat tugas (bisa diubah), uraian per hari
   diketik, foto dokumentasi disimpan sebagai berkas di server (/api/foto/…, tidak ikut state.js).
   Dokumen .docx dibuat dari template database/seed/template/laporan_perjalanan.docx (LAPDIN_TPL):
   tabel 1 = identitas & tanda tangan, tabel 2 = uraian per hari, tabel 3 = lampiran dokumentasi (2 foto per baris).
   Format isi uraian: baris biasa = paragraf · "1. …" = sub-judul (tebal, garis bawah) · "- …" / "• …" = butir,
   teks sebelum titik dua pertama (maks. 80 huruf) dicetak tebal. */
const HARI_LAP = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const LAP_KEY = "st.lapdin", LAP_MAXFOTO = 12;
let lapDB: LapDin[] = LS.get<LapDin[]>(LAP_KEY, []);
let lapCur: string | null = null;
/** status asisten Gemini (dari server; null = belum dimuat) · cadangan isi sebelum dirapikan (untuk Urungkan) */
let lapAi: { aktif: boolean; model: string } | null = null;
const lapUndo = new Map<string, string>();
const lapLocked = (l: LapDin): boolean => !!l.kunci;
const lapCanEdit = (l: LapDin): boolean => canWrite("lapdin") && !lapLocked(l);
async function lapAiLoad(): Promise<void> { try{ const r = await fetch("api/ai/status"); if (r.ok){ lapAi = await r.json(); if (lapGet(lapCur)) renderLapEd(); if (kakGet(kakCur)) renderKakEd(); } }catch(e){ lapAi = { aktif: false, model: "" }; } }
/* ---------- tombol Gemini (Laporan Perjalanan & KAK): satu klik → panel berisi versi rapi (atau draf) + saran penulisan.
   Isian TIDAK diganti otomatis: "Pakai versi ini" mengganti, "Sisipkan" menambah contoh di akhir — keduanya bisa diurungkan. ---------- */
interface AiSaran { saran: string; contoh: string }
const aiGemDB = new Map<string, { busy?: boolean; versi?: string; items?: AiSaran[]; kosong?: boolean }>();
function aiBelumAktif(): void { toast(`Asisten Gemini belum aktif — ${isAdmin ? "isi API key di Manajemen User, atau GEMINI_API_KEY di berkas .env server lalu restart" : "minta Admin mengisi API key Gemini"}.`, "warn"); }
/** pastikan status Gemini sudah dibaca; false (dan pesan) bila belum aktif */
async function aiSiap(): Promise<boolean> { if (!lapAi) await lapAiLoad(); if (lapAi?.aktif) return true; aiBelumAktif(); return false; }
const aiGemBtn = (key: string, attrs: string): string => { const b = !!aiGemDB.get(key)?.busy;
  return `<button class="btn sm pri" type="button" ${attrs} ${b ? "disabled" : ""} title="Gemini: kembangkan kata kunci / catatan menjadi tulisan esai (paragraf) + saran penulisan. Isian tidak diubah sampai Anda memilih.">${fi("magic-wand")} ${b ? "Gemini menulis…" : "Gemini"}</button>`; };
/** panel hasil: data-<pre>="gempakai" (ganti dengan versi), "saranins" + data-si (sisipkan contoh), "gemx" (tutup); extra = atribut tambahan (mis. data-ks) */
function aiGemHtml(key: string, pre: string, extra = ""): string {
  const s = aiGemDB.get(key); if (!s || s.busy || (!s.versi && !s.items)) return "";
  return `<div class="ai-saran"><div class="ai-saran-h">${fi("magic-wand")} <b>Gemini</b><span class="muted">· periksa dulu; isian belum diubah</span><span class="spacer"></span><button type="button" class="ib" data-${pre}="gemx" ${extra} title="Tutup">×</button></div>
    ${s.versi ? `<div class="ai-sub">${s.kosong ? "Draf esai" : "Versi esai"}</div><div class="ai-versi">${esc(s.versi)}</div><div class="actions" style="justify-content:flex-start;margin:6px 0 2px"><button type="button" class="btn sm pri" data-${pre}="gempakai" ${extra} title="Ganti isian dengan versi ini (bisa diurungkan)">Pakai versi ini</button></div>` : ""}
    ${s.items?.length ? `<details class="ai-srn"><summary>Saran penulisan (${s.items.length})</summary><ul>${s.items.map((x, i) => `<li><div class="ai-srn-t">${esc(x.saran)}${x.contoh ? `<div class="ai-srn-c" title="${esc(x.contoh)}">${esc(x.contoh)}</div>` : ""}</div>${x.contoh ? `<button type="button" class="btn sm" data-${pre}="saranins" data-si="${i}" ${extra} title="Sisipkan: ${esc(x.contoh)}">Sisipkan</button>` : ""}</li>`).join("")}</ul></details>` : ""}</div>`;
}
async function aiGemRun(key: string, body: { jenis: "lapdin" | "kak" | "lpel" | "linstr"; bagian: string; konteks: string; teks: string }, rerender: () => void): Promise<void> {
  if (aiGemDB.get(key)?.busy || !(await aiSiap())) return;
  aiGemDB.set(key, { busy: true }); rerender();
  try{
    const r = await fetch("api/ai/gemini", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.status === 401){ gcToLogin(); return; }
    const j = await r.json().catch(() => ({})) as { versi?: string; saran?: AiSaran[]; error?: string };
    if (!r.ok || (!j.versi && !Array.isArray(j.saran))) throw new Error(j.error || "HTTP " + r.status);
    aiGemDB.set(key, { versi: j.versi || "", items: j.saran || [], kosong: !body.teks.trim() });
  }catch(err){ aiGemDB.delete(key); toast("Gemini gagal: " + (err as Error).message, "err"); }
  finally{ const x = aiGemDB.get(key); if (x) x.busy = false; rerender(); }
}
/** sisipkan contoh saran ke akhir teks (paragraf baru) */
const aiSisip = (teks: string, contoh: string): string => (teks.trim() ? teks.replace(/\s+$/, "") + "\n" : "") + contoh;
const lapSave = (): void => { LS.set(LAP_KEY, lapDB); };
const lapSaveSoon = debounce(lapSave, 600);
const lapGet = (id: string | null): LapDin | undefined => id ? lapDB.find(x => x._id === id) : undefined;
const lapFotoUrl = (l: LapDin, f: LapFoto): string => `api/foto/lapdin-${l._id}-${f.id}`;
const lapTouch = (l: LapDin): void => { l.diubah = new Date().toISOString(); lapSaveSoon(); };
const lapHariTxt = (tgl: string): string => { const d = parseTgl(tgl); return d ? HARI_LAP[d.getDay()] + ", " + tgl : tgl; };

/* ---------- laporan baru dari surat tugas ---------- */
/** hari libur nasional (YYYY-MM-DD) yang dilewati saat menghitung tanggal laporan — isi bila perlu */
const LAP_LIBUR = new Set<string>([]);
/** tanggal laporan = tanggal akhir perjalanan (TGL_PULANG) + 3 hari; jatuh di Sabtu/Minggu/hari libur → maju ke hari kerja (Senin–Jumat) berikutnya */
function lapTglLaporan(akhir: Date): Date {
  const d = new Date(akhir.getFullYear(), akhir.getMonth(), akhir.getDate() + 3);
  for (let i = 0; i < 14 && (d.getDay() === 0 || d.getDay() === 6 || LAP_LIBUR.has(isoDt(d))); i++) d.setDate(d.getDate() + 1);
  return d;
}
/** identitas pelaksana dari Pegawai & Mitra: NIP (pegawai) / Sobat ID (mitra, bila tercatat di kolom NIP), jabatan */
function lapIdent(peg: string): { nama: string; nip: string; jabatan: string } {
  const p = pegMap()[peg]; if (!p) return { nama: pegLabel(peg), nip: "", jabatan: "" };
  const nip = String(p.nip || "").trim(), mit = isMitra(p);
  return { nama: p.nama, nip: !nip || /^-+$|terlampir/i.test(nip) ? "" : (mit ? "Sobat ID " : "") + nip, jabatan: String(p.jabatan || "").trim() || (mit ? "Mitra Statistik" : "") };
}
/** ST kolektif: pelaksana "Terlampir", ada daftar lampiran, atau lebih dari satu pelaksana → satu laporan bersama */
function lapIsKol(r: StRecord): boolean { return lapTimFromRec(r).length > 1; }   // > 1 orang berbeda (setelah nama ganda digabung)
/** petugas laporan kolektif dari daftar lampiran ST: Nama, NIP / Sobat ID, Jabatan, wilayah = kampung tujuan ST.
    Satu orang hanya sekali, walau tercatat ganda (kode sama, atau nama sama di Pegawai & Mitra). */
const lapNmKey = (s: string): string => acNorm(String(s || "").split(",")[0]).replace(/[^a-z]/g, "");
const lapDedup = (tim: LapTim[]): LapTim[] => { const seen = new Set<string>(); return tim.filter(x => { const k = lapNmKey(x.nama) || x.peg; if (seen.has(k) || seen.has("#" + x.peg)) return false; seen.add(k); seen.add("#" + x.peg); return true; }); };
function lapTimFromRec(r: StRecord): LapTim[] {
  const wil = String(computeC(r).TEMPAT_TUJUAN || "");
  return lapDedup(teamOf(r).codes.map(c => { const id = lapIdent(c); return { peg: c, nama: id.nama, nip: id.nip, jabatan: id.jabatan, wil }; }));
}
const lapNamaTim = (l: LapDin): string => l.tim?.length ? `${String(l.tim[0].nama).split(",")[0]}${l.tim.length > 1 ? ` dkk. (${l.tim.length} orang)` : ""}` : String(l.nama).split(",")[0];
/** isi ulang kolom identitas dari surat tugas (Nama, NIP, Jabatan, No. ST, tanggal ST, maksud, tujuan, tanggal kegiatan) */
function lapFillFromRec(l: LapDin, r: StRecord): void {
  const F = computeC(r), a = parseTgl(r.TGL_PERGI), b = parseTgl(r.TGL_PULANG) || a, id = lapIdent(l.peg);
  if (l.tim){ const tim = lapTimFromRec(r);
    if (tim.length > 1){ l.tim = tim; Object.assign(id, { nama: lapNamaTim(l), nip: "", jabatan: "" }); }
    else { delete l.tim; if (tim[0]) l.peg = tim[0].peg; Object.assign(id, lapIdent(l.peg)); } }   // ternyata hanya 1 orang → laporan perorangan
  Object.assign(l, { nama: id.nama, nip: id.nip, jabatan: id.jabatan, noSt: String(F.NOMOR_ST || ""), tglSt: String(F.TGL_TERBIT_ST || ""), kegiatan: String(F.MAKSUD__TUJUAN || ""),
    tujuan: String(F.TEMPAT_TUJUAN || ""), tglKeg: a && b ? fmtRange(isoDt(a), isoDt(b)) : l.tglKeg, tempat: "Maybrat", tgl: b ? fmtDate(lapTglLaporan(b)) : l.tgl });
  lapSyncHari(l, a, b);
}
/** hari uraian = tiap tanggal perjalanan ST (TGL_PERGI … TGL_PULANG, maks. 31); isi hari yang sudah ditulis tetap (dicocokkan menurut tanggal).
    Hari di luar rentang dibuang bila kosong, dipertahankan bila sudah berisi. */
function lapSyncHari(l: LapDin, a: Date | null, b: Date | null): void {
  if (!a || !b) return;
  const by = new Map(l.hari.map(h => [h.tgl, h])), out: LapHari[] = [];
  for (const d = new Date(a); d <= b && out.length < 31; d.setDate(d.getDate() + 1)){ const t = fmtDate(d); out.push(by.get(t) || { tgl: t, judul: "", isi: "" }); by.delete(t); }
  for (const h of by.values()) if (h.judul.trim() || h.isi.trim()) out.push(h);
  out.sort((x, y) => (parseTgl(x.tgl)?.getTime() ?? 0) - (parseTgl(y.tgl)?.getTime() ?? 0));
  l.hari = out;
}
/** ringkasan selalu mengikuti ST terbaru (tidak bisa diubah manual); simpan hanya bila berubah */
function lapSyncRec(l: LapDin, r: StRecord): void {
  const keys = ["nama", "nip", "jabatan", "noSt", "tglSt", "kegiatan", "tujuan", "tglKeg", "tempat", "tgl", "tim", "hari"] as const, snap = (): string => JSON.stringify(keys.map(k => l[k]));
  const before = snap(); lapFillFromRec(l, r); if (snap() !== before) lapTouch(l);
}
/** ringkasan Surat Tugas (hanya baca) */
function lapRecapHtml(l: LapDin, ada: boolean): string {
  const row = (k: string, v: string): string => `<dt>${k}</dt><dd>${v || `<span class="muted">—</span>`}</dd>`;
  const tim = l.tim ? lapDedup(l.tim) : null;
  const pel = tim ? `<b>Terlampir · ${tim.length} petugas</b><table class="lp-rtim"><tbody>${tim.map((x, i) => `<tr><td class="muted">${i + 1}.</td><td><b>${esc(x.nama)}</b>${x.nip ? `<div class="lsub">${esc(x.nip)}</div>` : ""}</td><td>${esc(x.jabatan || "—")}</td><td>${esc(x.wil || "—")}</td></tr>`).join("")}</tbody></table>`
    : `<b>${esc(l.nama)}</b>${l.nip ? ` <span class="muted">· ${esc(l.nip)}</span>` : ""}`;
  return `<div class="lp-recap" aria-readonly="true">${ada ? "" : `<div class="lp-lockmsg">Surat tugas asal sudah tidak ada — ringkasan terakhir yang tersimpan.</div>`}<dl>
      ${row("Nomor ST", `${esc(l.noSt)}${l.tglSt ? ` <span class="muted">· ${esc(l.tglSt)}</span>` : ""}`)}${row("Pelaksana", pel)}${tim ? "" : row("Jabatan", esc(l.jabatan))}
      ${row("Tujuan / Kampung", esc(l.tujuan))}${row("Tanggal pelaksanaan", esc(l.tglKeg))}${row("Maksud", esc(l.kegiatan))}${row("Tanggal laporan", `${esc(`${l.tempat}, ${l.tgl}`)} <span class="muted">· otomatis: tanggal pulang + 3 hari, hari kerja</span>`)}</dl></div>`;
}
function lapFromRec(r: StRecord, peg: string): LapDin {
  const F = computeC(r), a = parseTgl(r.TGL_PERGI), b = parseTgl(r.TGL_PULANG) || a;
  const asal = String(F.TEMPAT_BERANGKAT || "Kabupaten Maybrat"), tujuan = String(F.TEMPAT_TUJUAN || "");
  const hari: LapHari[] = [];
  if (a && b) for (const d = new Date(a); d <= b && hari.length < 31; d.setDate(d.getDate() + 1)) hari.push({ tgl: fmtDate(d), judul: "", isi: "" });
  if (hari.length > 1 && tujuan){ hari[0].judul = `Perjalanan Berangkat dari ${asal} Menuju ${tujuan}`; hari[hari.length - 1].judul = `Perjalanan Pulang dari ${tujuan} Menuju ${asal}`; }
  const now = new Date().toISOString();
  const kol = lapIsKol(r), tim = kol ? lapTimFromRec(r) : undefined, id = kol ? { nama: "", nip: "", jabatan: "" } : lapIdent(peg);
  if (kol){ peg = "*"; id.nama = lapNamaTim({ tim, nama: "" } as LapDin); }
  return { _id: newId(), recId: r._id || "", peg, ...(tim ? { tim } : {}), nama: id.nama, nip: id.nip, jabatan: id.jabatan, noSt: String(F.NOMOR_ST || ""), tglSt: String(F.TGL_TERBIT_ST || ""),
    kegiatan: String(F.MAKSUD__TUJUAN || ""), tujuan, tglKeg: a && b ? fmtRange(isoDt(a), isoDt(b)) : "",
    tempat: "Maybrat", tgl: b ? fmtDate(lapTglLaporan(b)) : today(), hari, foto: hari.map(h => ({ id: newId(), cap: h.judul, tgl: h.tgl })), dibuat: now, diubah: now };
}
/** buka laporan surat + pelaksana ini; buat baru bila belum ada */
function lapOpenFor(r: StRecord, peg: string): void {
  const kol = lapIsKol(r);
  let l = kol ? lapDB.find(x => x.recId === r._id && !!x.tim) : lapDB.find(x => x.recId === r._id && (x.peg === peg || x.peg === "*"));
  if (!l){ l = lapFromRec(r, peg); lapDB.push(l); lapSave(); toast(kol ? `ST kolektif (Terlampir) — satu laporan untuk ${l.tim!.length} petugas dibuat; lengkapi uraian & foto.` : "Laporan baru dibuat dari surat tugas — lengkapi uraian & foto.", "ok"); }
  if (kol) peg = "*";
  lapCur = l._id; if (!$("#v-lapdin").classList.contains("on")) show("lapdin"); else renderLap();
  requestAnimationFrame(() => $("#lapEd").scrollIntoView({ behavior: "smooth", block: "start" }));
}

/* ---------- tampilan ---------- */
/** menu Laporan › Laporan Perjalanan: pemilih surat tugas + editor (daftarnya di Laporan › Daftar) */
function renderLap(): void { if (!lapAi) void lapAiLoad(); renderStPick("lap"); renderLapEd(); }
/** menu Laporan › Daftar: laporan perjalanan dinas, KAK, daftar hadir & undangan */
let lapDTab = "lap";
/* ---------- dropdown tahun Laporan › Daftar: hanya dokumen tahun terpilih; kembali ke tahun komputer setiap menu dibuka ----------
   tahun dokumen = tahun Surat Tugas sumbernya (Laporan Perjalanan: recId; Daftar Hadir/Undangan/Instruktur/Pelatihan: recs[0]); KAK = T.A.-nya;
   tanpa Surat Tugas → tahun dibuat */
let ldTh = "";
function ldTahun(d: { recId?: string; recs?: string[]; tahun?: string; dibuat?: string }): string {
  if (d.tahun) return String(d.tahun);
  const rid = d.recId || d.recs?.[0], rec = rid ? records.find(x => x._id === rid) : undefined, y = rec ? stYear(rec) : null; if (y) return String(y);
  return String(d.dibuat || "").slice(0, 4) || String(new Date().getFullYear());
}
const ldThOk = (d: Parameters<typeof ldTahun>[0]): boolean => ldTahun(d) === (ldTh || String(new Date().getFullYear()));
function renderLapDaftar(): void {
  { const skr = String(new Date().getFullYear()); if (!ldTh) ldTh = skr;
    const semua: Parameters<typeof ldTahun>[0][] = [...lapDB, ...kakDB, ...dhDB, ...undDB, ...insDB, ...lpelDB];
    const ys = [...new Set([skr, ...semua.map(ldTahun)])].sort((a, b) => b.localeCompare(a));
    $("#ldYear").innerHTML = ys.map(y => `<option value="${y}" ${y === ldTh ? "selected" : ""}>Tahun ${y}${y === skr ? " (sekarang)" : ""}</option>`).join(""); }
  $$<HTMLButtonElement>("#ldTabs button").forEach(b => b.classList.toggle("on", b.dataset.ld === lapDTab));
  $("#ldLap").hidden = lapDTab !== "lap"; $("#ldKak").hidden = lapDTab !== "kak"; $("#ldDh").hidden = lapDTab !== "dh"; $("#ldUnd").hidden = lapDTab !== "und"; $("#ldIns").hidden = lapDTab !== "ins"; $("#ldLpel").hidden = lapDTab !== "lpel";
  renderLapList(); renderKakList(); renderDhList(); renderUndList(); renderInsList(); renderLpelList();
  /* jumlah di tab = dokumen tahun terpilih */
  ([["#cLapD", lapDB], ["#cKakD", kakDB], ["#cDhD", dhDB], ["#cUndD", undDB], ["#cInsD", insDB], ["#cLpelD", lpelDB]] as [string, Parameters<typeof ldTahun>[0][]][]).forEach(([id, L]) => { const el = document.querySelector(id); if (el) el.textContent = String(L.filter(ldThOk).length); });
}
$("#ldYear").addEventListener("change", e => { ldTh = tg(e).value; renderLapDaftar(); });
/* ---------- Jumlah baris per halaman (10 bawaan / 20 / 30 / 50 / 100 / semua) — disimpan lokal per daftar (st.nav.pager):
   Laporan › Daftar (tiap tab), Database (Pegawai & Mitra, kampung & tarif, kode klasifikasi, POK), Daftar RAB, Catat UP / TUP, Permintaan Revisi.
   Tabel: baris = tr di tbody (tr.items = baris anak, ikut induk di atasnya). Daftar div (Catat UP / TUP): baris = .trow.
   Bilah halaman dipasang di bawah tiap daftar; MutationObserver menerapkan ulang setiap kali isinya dirender. ---------- */
const LD_TBL = ["lapTbl", "kakTbl", "dhTbl", "undTbl", "insTbl", "lpelTbl", "spjTbl", "tPeg", "tKam", "tTarif", "tKode", "tPok", "rblTbl", "revTbl", "tupTbl"], LD_N = [10, 20, 30, 50, 100, 0], LD_N0 = 10;
const ldPg: Record<string, { n: number; p: number }> = LS.get<Record<string, { n: number; p: number }>>("st.nav.pager", {});
/** wadah baris: tbody untuk tabel, elemen itu sendiri untuk daftar div */
const ldBody = (el: HTMLElement | null): HTMLElement | null => !el ? null : el.tagName === "TABLE" ? el.querySelector("tbody") : el;
function ldPager(id: string): void {
  const el = document.getElementById(id), tb = ldBody(el), bar = document.querySelector<HTMLElement>(`.ld-pager[data-pg="${id}"]`); if (!el || !tb || !bar) return;
  const tabel = el.tagName === "TABLE", semua = [...tb.children] as HTMLElement[];
  const anak = (r: HTMLElement): boolean => tabel && r.classList.contains("items");
  const rows = tabel ? semua.filter(r => (r as HTMLTableRowElement).cells.length > 1 && !anak(r) && !r.dataset.lv) : semua.filter(r => r.classList.contains("trow"));   // baris data
  const st = ldPg[id] ||= { n: LD_N0, p: 1 }, n = st.n, tot = rows.length, hal = n ? Math.max(1, Math.ceil(tot / n)) : 1;
  st.p = Math.min(Math.max(1, st.p), hal);
  rows.forEach((r, i) => { r.hidden = !!n && (i < (st.p - 1) * n || i >= st.p * n); });
  if (tabel){ let induk = false; for (const r of semua){ if (r.dataset.lv) continue; if (anak(r)) r.hidden = induk; else induk = r.hidden; }
    /* baris induk bertingkat (POK: data-lv) tampil bila ada baris data yang tampil di kelompoknya — sampai baris induk setingkat / lebih tinggi berikutnya */
    semua.forEach((h, i) => { if (!h.dataset.lv) return; const lv = +h.dataset.lv; let on = false;
      for (let j = i + 1; j < semua.length; j++){ const r = semua[j]; if (r.dataset.lv && +r.dataset.lv <= lv) break; if (!r.dataset.lv && !anak(r) && !r.hidden){ on = true; break; } }
      h.hidden = !on; }); }
  bar.hidden = !tot;
  bar.innerHTML = `<label>Tampilkan <select data-pgn aria-label="Jumlah baris per halaman">${LD_N.map(v => `<option value="${v}" ${v === n ? "selected" : ""}>${v || "Semua"}</option>`).join("")}</select> baris</label>
    <span class="muted">${n ? `${(st.p - 1) * n + 1}–${Math.min(st.p * n, tot)}` : `1–${tot}`} dari ${tot}</span>
    ${hal > 1 ? `<span class="spacer"></span><button type="button" class="btn sm" data-pgp="-1" ${st.p <= 1 ? "disabled" : ""} aria-label="Halaman sebelumnya">‹</button><span>Hal. ${st.p} / ${hal}</span><button type="button" class="btn sm" data-pgp="1" ${st.p >= hal ? "disabled" : ""} aria-label="Halaman berikutnya">›</button>` : ""}`;
}
for (const id of LD_TBL){
  const t = document.getElementById(id), tb = ldBody(t); if (!t || !tb) continue;
  const bar = document.createElement("div"); bar.className = "ld-pager"; bar.dataset.pg = id; bar.hidden = true; (t.closest(".tblwrap") || t).after(bar);
  new MutationObserver(() => ldPager(id)).observe(tb, { childList: true });
}
document.addEventListener("change", e => { const s = e.target as HTMLSelectElement, bar = s.closest?.<HTMLElement>(".ld-pager"); if (!bar || !bar.dataset.pg || !s.matches("[data-pgn]")) return;
  const id = bar.dataset.pg; ldPg[id] = { n: +s.value, p: 1 }; LS.set("st.nav.pager", ldPg); ldPager(id); });
document.addEventListener("click", e => { const b = tg(e).closest<HTMLElement>(".ld-pager [data-pgp]"); if (!b) return;
  const id = b.closest<HTMLElement>(".ld-pager")!.dataset.pg; if (!id) return; const st = ldPg[id] ||= { n: LD_N0, p: 1 }; st.p += +b.dataset.pgp!; ldPager(id); });
/* pindah menu (sidebar) atau tab (.subtabs, bulan TUP/UP) → semua daftar kembali ke halaman 1 dan 10 baris per halaman.
   Fase capture: berjalan sebelum handler tab merender ulang daftarnya. */
document.addEventListener("click", e => {
  const t = tg(e).closest?.<HTMLElement>("nav button[data-v], .subtabs button, .subtabs [role=tab], #tupMonths button"); if (!t) return;
  for (const st of Object.values(ldPg)){ st.p = 1; st.n = LD_N0; }   // halaman & jumlah baris kembali ke bawaan (10)
  listPage = 1; listN = LD_N0; LS.set("st.nav.pager", ldPg); LS.set("st.nav.listPg", listN);
  /* menu yang dibuka tanpa merender ulang daftarnya: terapkan ulang halaman 1 setelah handler selesai */
  setTimeout(() => { for (const id of LD_TBL) ldPager(id); if ($("#v-list").classList.contains("on")) renderList(); }, 0);
}, true);
$("#ldTabs").addEventListener("click", e => { const b = tg(e).closest<HTMLElement>("[data-ld]"); if (!b) return; lapDTab = b.dataset.ld || "lap"; renderLapDaftar(); });
$("#v-lapdaftar").addEventListener("click", e => { const go = tg(e).closest<HTMLElement>("[data-go]")?.dataset.go; if (go){ if (go === "lapdin") lapCur = null; if (go === "kak") kakCur = null; if (go === "dhadir") dhCur = null; if (go === "undangan") undCur = null; if (go === "linstr") insCur = null; if (go === "lpel") lpelCur = null; show(go); } });
/* ---------- pemilih Surat Tugas: pilih ST → pilih pelaksana → laporan terbuka dengan identitas terisi ---------- */
const lapStLbl = (r: StRecord): string => { const F = computeC(r); return `${F.NOMOR_ST} · ${String(F.MAKSUD__TUJUAN || "(tanpa maksud)").slice(0, 70)}${F.TGL_PERGI ? " · " + F.TGL_PERGI : ""}`; };
/* ---------- pemilih Surat Tugas bersama (grup Laporan): tahun + ketik nama / nomor surat / maksud → hasil + tombol aksi ----------
   [data-stpk="lap"] Laporan Perjalanan (tombol per pelaksana / kolektif) · "dh" Daftar Hadir & "und" Undangan (hanya ST jenis Pelatihan). */
type StPk = "lap" | "dh" | "und" | "ins" | "lpel" | "spj";
const STPK_MAX = 30, STPK_BARU = 5, stPkYear: Partial<Record<StPk, string>> = {};
/** pemilih yang kolom pencariannya sedang aktif (diklik) — tanpa ketikan menampilkan 5 surat tugas terbaru dibuat */
const stPkOpen = new Set<StPk>();
/** instruktur hanya berstatus pegawai (bukan mitra) */
const insPegawai = (r: StRecord, P = pegMap()): string[] => teamOf(r, P).codes.filter(c => { const p = P[c]; return !!p && !isMitra(p) && !isSystemPeg(p); });
const stPkPool = (k: StPk): StRecord[] => records.filter(r => r._id && (k === "ins" ? insPegawai(r).length : teamOf(r).codes.length) && (k === "lap" || k === "spj" || isPelatihan(r)));
const stPkHay = (r: StRecord): string => hayOf(r) + " " + teamOf(r).codes.map(c => pegMap()[c]?.nama || "").join(" ").toLowerCase();
function stPkAksi(k: StPk, r: StRecord): string {
  if (k === "lap"){ const P = pegMap(), tm = teamOf(r, P);
    if (lapIsKol(r)){ const ada = lapDB.some(x => x.recId === r._id && !!x.tim);
      return `<button type="button" class="btn sm${ada ? "" : " pri"}" data-lpnew="${esc(r._id)}|*" title="ST Terlampir — satu laporan untuk semua petugas">${ada ? fi("folder-open") : fi("plus")} Laporan kolektif · ${tm.codes.length} petugas</button>`; }
    return tm.codes.map(c => { const ada = lapDB.some(x => x.recId === r._id && x.peg === c);
      return `<button type="button" class="btn sm${ada ? "" : " pri"}" data-lpnew="${esc(r._id)}|${esc(c)}" title="${ada ? "Buka laporan yang sudah ada" : "Buat laporan untuk pelaksana ini"}">${ada ? fi("folder-open") : fi("plus")} ${esc(String(P[c]?.nama || c).split(",")[0])}</button>`; }).join("") || `<span class="muted">Tidak ada pelaksana</span>`; }
  if (k === "spj"){ const n = teamOf(r).codes.length, ada = spjAdaSt(r);
    return `<button type="button" class="btn sm${ada >= n ? "" : " pri"}" data-stpk-go="${esc(r._id)}" title="${ada >= n ? "Semua pelaksana sudah ada di Pemeriksaan SPJ" : "Tambahkan pelaksana surat tugas ini ke Pemeriksaan SPJ"}">${ada >= n ? fi("list-check") + " Sudah ada" : fi("plus") + " Tambah"} · ${n} petugas</button>`; }
  if (k === "ins"){ const P = pegMap(); return insPegawai(r, P).map(c => { const ada = insDB.some(x => x.recs?.includes(r._id!) && x.peg === c);
    return `<button type="button" class="btn sm${ada ? "" : " pri"}" data-stpk-go="${esc(r._id)}" data-peg="${esc(c)}" title="${ada ? "Buka laporan instruktur yang sudah ada" : "Buat laporan instruktur untuk orang ini"}">${ada ? fi("folder-open") : fi("plus")} ${esc(String(P[c]?.nama || c).split(",")[0])}</button>`; }).join(""); }
  const ada = (k === "dh" ? dhDB : k === "und" ? undDB : lpelDB).some(x => x.recs?.includes(r._id!)), nm = k === "dh" ? "daftar hadir" : k === "und" ? "undangan" : "laporan pelatihan";
  return `<button type="button" class="btn sm${ada ? "" : " pri"}" data-stpk-go="${esc(r._id)}">${ada ? fi("folder-open") + " Buka " + nm : fi("plus") + " Buat " + nm} · ${teamOf(r).codes.length} orang</button>`;
}
function renderStPick(k: StPk): void {
  const box = document.querySelector<HTMLElement>(`.stpk[data-stpk="${k}"]`); if (!box) return;
  const pool = stPkPool(k), ys = [...new Set(pool.map(r => String(stYear(r) || "")).filter(Boolean))].sort().reverse();
  if (stPkYear[k] == null) stPkYear[k] = ys.includes(String(angYear)) ? String(angYear) : (ys[0] || "");
  const ySel = box.querySelector<HTMLSelectElement>("[data-stpk-y]")!, y = stPkYear[k]!;
  ySel.innerHTML = `<option value="">Semua tahun</option>` + ys.map(v => `<option value="${v}" ${v === y ? "selected" : ""}>Tahun ${v}</option>`).join("");
  ySel.value = y;
  const ts = box.querySelector<HTMLInputElement>("[data-stpk-q]")!.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = pool.filter(r => (!y || String(stYear(r) || "") === y) && ts.every(t => stPkHay(r).includes(t))).sort(byYearNo).reverse();
  const res = box.querySelector<HTMLElement>(".stpk-r")!;
  /* daftar baru muncul setelah mengetik nama / nomor surat; sebelum itu hanya keterangan jumlah */
  if (!ts.length && !stPkOpen.has(k)){ res.hidden = true; res.innerHTML = "";
    box.querySelector<HTMLElement>(".stpk-n")!.textContent = `${hits.length} surat tugas${k === "lap" || k === "spj" ? "" : " pelatihan"}${y ? " tahun " + y : ""} — ketik nama petugas atau nomor surat untuk mencari`; return; }
  /* kolom diklik tanpa ketikan → 5 surat tugas yang paling akhir dibuat (urutan simpan di daftar surat tugas) */
  if (!ts.length){ const urut = new Map(records.map((r, i) => [r, i])), baru = [...hits].sort((a, b) => (urut.get(b) || 0) - (urut.get(a) || 0)).slice(0, STPK_BARU);
    hits.length = 0; hits.push(...baru); }
  res.hidden = false;
  box.querySelector<HTMLElement>(".stpk-n")!.textContent = !ts.length ? `${hits.length} surat tugas${k === "lap" || k === "spj" ? "" : " pelatihan"} terbaru dibuat${y ? " (tahun " + y + ")" : ""} — ketik nama petugas atau nomor surat untuk mencari yang lain` : `${hits.length} surat tugas${k === "lap" || k === "spj" ? "" : " pelatihan"}${y ? " tahun " + y : ""}${ts.length ? " cocok" : ""}${hits.length > STPK_MAX ? ` · ${STPK_MAX} terbaru ditampilkan — ketik nama / nomor untuk mempersempit` : ""}`;
  box.querySelector<HTMLElement>(".stpk-r")!.innerHTML = hits.slice(0, STPK_MAX).map(r => { const F = computeC(r);
    return `<div class="lp-hit"><div class="lp-hit-t"><b>${esc(F.NOMOR_ST)}</b> · ${esc(F.MAKSUD__TUJUAN || "(tanpa maksud)")}<div class="lsub">${esc(F.TEMPAT_TUJUAN || "")}${F.TGL_PERGI ? " · " + esc(F.TGL_PERGI) + (F.TGL_PULANG && F.TGL_PULANG !== F.TGL_PERGI ? " – " + esc(F.TGL_PULANG) : "") : ""}</div></div>
      <div class="lp-hit-p">${stPkAksi(k, r)}</div></div>`; }).join("")
    || `<div class="muted" style="padding:10px">Tidak ada surat tugas${k === "lap" || k === "spj" ? "" : " jenis Pelatihan"} yang cocok.</div>`;
}
document.addEventListener("input", debounce((e: Event) => { const q = (e.target as HTMLElement).closest?.<HTMLElement>(".stpk"); if (q && (e.target as HTMLElement).matches("[data-stpk-q]")) renderStPick(q.dataset.stpk as StPk); }, 150));
/* klik / fokus kolom pencarian → tampilkan 5 terbaru; fokus keluar dari pemilih → tutup lagi (bila belum ada ketikan) */
document.addEventListener("focusin", e => { const t = tg(e), q = t.closest?.<HTMLElement>(".stpk"); if (!q || !t.matches("[data-stpk-q]")) return; const k = q.dataset.stpk as StPk; if (!stPkOpen.has(k)){ stPkOpen.add(k); renderStPick(k); } });
document.addEventListener("click", e => { const t = tg(e), q = t.closest?.<HTMLElement>(".stpk"); if (!q || !t.matches("[data-stpk-q]")) return; const k = q.dataset.stpk as StPk; if (!stPkOpen.has(k)){ stPkOpen.add(k); renderStPick(k); } });
document.addEventListener("focusout", e => { const q = tg(e).closest?.<HTMLElement>(".stpk"); if (!q) return; const k = q.dataset.stpk as StPk;
  setTimeout(() => { if (q.contains(document.activeElement)) return; if (stPkOpen.delete(k)) renderStPick(k); }, 200); });
document.addEventListener("change", e => { const t = tg(e), q = t.closest<HTMLElement>(".stpk"); if (!q || !t.matches("[data-stpk-y]")) return; stPkYear[q.dataset.stpk as StPk] = (e.target as HTMLSelectElement).value; renderStPick(q.dataset.stpk as StPk); });
document.addEventListener("click", e => {
  const t = tg(e), q = t.closest<HTMLElement>(".stpk"); if (!q) return; const k = q.dataset.stpk as StPk;
  const lp = t.closest<HTMLElement>("[data-lpnew]")?.dataset.lpnew;
  if (lp && k === "lap"){ const [rid, peg] = lp.split("|"), r = records.find(x => x._id === rid); if (r) lapOpenFor(r, peg); return; }
  const go = t.closest<HTMLElement>("[data-stpk-go]")?.dataset.stpkGo, r = go ? records.find(x => x._id === go) : undefined; if (!r) return;
  if (k === "spj") spjAddFromSt(r); else if (k === "dh") dhOpenFor(r); else if (k === "und") undOpenFor(r); else if (k === "lpel") lpelOpenFor(r);
  else if (k === "ins") insOpenFor(r, t.closest<HTMLElement>("[data-peg]")?.dataset.peg || "");
});
function renderLapList(): void {
  const list = lapDB.filter(ldThOk).sort((a, b) => b.diubah.localeCompare(a.diubah));
  $("#lapTbl tbody").innerHTML = list.map(l => { const isi = l.hari.filter(h => h.isi.trim()).length, foto = l.foto.filter(f => f.w).length;
    return `<tr data-lid="${esc(l._id)}" class="${l._id === lapCur ? "on" : ""}"><td><div class="lt-title" data-la="open" title="Buka &amp; ubah">${esc(l.kegiatan || "(tanpa kegiatan)")}</div><div class="lsub">${esc(l.noSt)}${l.tujuan ? " · " + esc(l.tujuan) : ""}${l.tglKeg ? " · " + esc(l.tglKeg) : ""}</div></td>
      <td><div class="ld-nm">${esc(lapNamaTim(l))}</div><div class="ld-tags">${l.tim ? `<span class="tag">kolektif</span>` : ""}${l.kunci ? `<span class="tag ok" title="Dikunci ${esc(l.kunci.oleh)} · ${esc(l.kunci.tgl)}">${fi("lock")} terkunci</span>` : ""}</div></td>
      <td class="hide-sm"><span class="tag ${isi < l.hari.length ? "warn" : "ok"}">${isi}/${l.hari.length} hari</span><div class="lsub">${foto} foto</div></td>
      <td class="acts"><button class="ib" data-la="prev" title="Pratinjau dokumen">${fi("eye")}</button><button class="ib" data-la="doc" title="Unduh laporan (.docx)">${fi("download")}</button><button class="ib" data-la="open" title="Edit">${fi("edit")}</button>${canDo("lapdin", "edit") && !l.kunci ? `<button class="ib del" data-la="del" title="Hapus laporan">${fi("trash")}</button>` : ""}</td></tr>`; }).join("")
    || `<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Belum ada laporan — buat lewat menu Laporan › Laporan Perjalanan.</td></tr>`;
  $("#lapInfo").textContent = lapDB.length ? `${lapDB.length} laporan` : ""; $("#cLapD").textContent = String(lapDB.length);
}
function renderLapEd(): void {
  const l = lapGet(lapCur), ed = $("#lapEd");
  if (!l){ ed.hidden = true; ed.innerHTML = ""; return; }
  ed.hidden = false; ed.classList.toggle("lp-locked", !lapCanEdit(l));
  const rec = records.find(r => r._id === l.recId); if (rec && lapCanEdit(l)) lapSyncRec(l, rec);
  const ai = !!lapAi?.aktif && lapCanEdit(l), aiBtn = lapCanEdit(l);
  ed.innerHTML = `<div class="ltool"><h2 style="margin:0">Laporan · ${esc(lapNamaTim(l))}${l.tim ? ` <span class="tag">kolektif</span>` : ""}</h2><span class="spacer"></span>
      <button class="btn" type="button" data-le="close">Tutup</button>${canDo("lapdin", "approve") ? `<button class="btn" type="button" data-le="lock" data-ro-ok>${fi("lock")} ${l.kunci ? "Buka kunci" : "Kunci laporan"}</button>` : ""}<button class="btn" type="button" data-le="prev" data-ro-ok>${fi("eye")} Pratinjau</button>${lapCanEdit(l) ? `<button class="btn" type="button" data-le="save">${fi("disk")} Simpan</button>` : ""}<button class="btn pri" type="button" data-le="doc" data-ro-ok>${fi("download")} Unduh .docx</button></div>
    ${l.kunci ? `<div class="lp-lockmsg">${fi("lock")} Dikunci oleh <b>${esc(l.kunci.oleh)}</b> pada ${esc(l.kunci.tgl)} — tidak bisa diubah${canDo("lapdin", "approve") ? "; klik Buka kunci untuk menyunting lagi" : ""}.</div>` : !canWrite("lapdin") ? `<div class="lp-lockmsg">${fi("lock")} Mode lihat saja.</div>` : ""}
    <h3 class="lp-h">Ringkasan Surat Tugas <span class="tag lp-auto">${fi("lock")} otomatis dari ST</span></h3>
    ${lapRecapHtml(l, !!rec)}
    <h3 class="lp-h">Uraian kegiatan per hari</h3>
    ${ai ? `<div class="hint lp-ai-h">${fi("magic-wand")} <span>Asisten Gemini aktif (${esc(lapAi!.model)}) — tulis <b>kata kunci</b> kegiatan hari itu, lalu klik <b>Gemini</b> — kata kunci dikembangkan menjadi tulisan esai (paragraf), ditambah saran penulisan. Isian baru berubah setelah Anda memilih, dan selalu bisa diurungkan.</span></div>` : lapAi && !lapAi.aktif && canWrite("lapdin") ? `<div class="hint">Asisten Gemini belum aktif — ${isAdmin ? "isi API key di Manajemen User." : "minta Admin mengisi API key di Manajemen User."}</div>` : ""}
    <div class="hint lp-fmt">Format isi: baris biasa = paragraf · <code>1. Judul sesi</code> = sub-judul tebal bergaris bawah · <code>- Label: penjelasan</code> = butir, teks sebelum titik dua dicetak tebal.</div>
    ${l.hari.map((h, i) => `<div class="lp-day" data-hi="${i}"><div class="lp-day-h"><input class="lp-tgl" value="${esc(h.tgl)}" readonly disabled title="Tanggal perjalanan otomatis dari Surat Tugas — tidak bisa diubah" aria-label="Tanggal perjalanan hari ke-${i + 1} (otomatis dari Surat Tugas)"><span class="muted lp-hr">${esc(parseTgl(h.tgl) ? HARI_LAP[parseTgl(h.tgl)!.getDay()] : "tanggal tidak dikenali")}</span><span class="spacer"></span>
        ${aiBtn ? aiGemBtn(l._id + "|" + i, 'data-le="gem"') : ""}
        ${lapUndo.has(l._id + "|" + i) ? `<button class="btn sm" type="button" data-le="undo" title="Kembalikan isi sebelum diganti / disisipi Gemini">↶ Urungkan</button>` : ""}</div>
      <input data-lh="judul" value="${esc(h.judul)}" placeholder="Judul, mis. Pembukaan Kegiatan dan Sesi Materi Hari Pertama" class="lp-judul">
      <textarea data-lh="isi" rows="${Math.min(16, Math.max(4, h.isi.split("\n").length + 1))}" placeholder="Pada hari ${esc(lapHariTxt(h.tgl))}, ${l.tim ? "kami" : "saya"} …">${esc(h.isi)}</textarea>${aiGemHtml(l._id + "|" + i, "le")}</div>`).join("")}
    <div class="hint">${fi("lock")} Tanggal perjalanan mengikuti Surat Tugas (${esc(l.tglKeg || "-")}); ubah tanggalnya di Surat Tugas bila keliru.</div>
    <h3 class="lp-h">Lampiran dokumentasi <span class="muted" style="font-weight:400;font-size:13px">· ${l.foto.length}/${LAP_MAXFOTO} · foto diperkecil otomatis (maks. 1600 px)</span></h3>
    <div class="lp-fotos">${l.foto.map((f, i) => `<div class="lp-foto" data-fi="${i}">
        <label class="lp-img" title="${f.w ? "Ganti foto" : "Pilih foto"}">${f.w ? `<img src="${esc(lapFotoUrl(l, f))}?v=${f.v || 0}" alt="Dokumentasi ${i + 1}" loading="lazy">` : `<span>${fi("picture")}<br>Pilih foto</span>`}<input type="file" accept="image/jpeg,image/png,image/webp" data-lfile hidden></label>
        <div class="lp-cap"><b>Dokumentasi ${i + 1}</b><input data-lc="cap" value="${esc(f.cap)}" placeholder="Keterangan foto"><input data-lc="tgl" value="${esc(f.tgl)}" placeholder="Tanggal (boleh kosong)">
        <div class="actions">${f.w ? `<button class="btn sm" type="button" data-le="unfoto">Lepas foto</button>` : ""}<button class="ib del" type="button" data-le="delfoto" title="Hapus kotak dokumentasi ini">${fi("trash")}</button></div></div></div>`).join("")}
      ${l.foto.length < LAP_MAXFOTO ? `<button type="button" class="lp-add" data-le="addfoto">${fi("plus")}<br>Tambah dokumentasi</button>` : ""}</div>
    <div class="muted" style="font-size:12px;margin-top:10px">Tersimpan otomatis · diubah ${esc(new Date(l.diubah).toLocaleString("id-ID"))}</div>`;
  lapAcPasang(ed, LAP_AC.lap);
}

/* ---------- interaksi ---------- */
$("#lapTbl").addEventListener("click", async e => {
  const a = tg(e).closest<HTMLElement>("[data-la]")?.dataset.la, id = tg(e).closest<HTMLElement>("[data-lid]")?.dataset.lid, l = lapGet(id || null);
  if (!a || !l) return;
  if (a === "open"){ lapCur = l._id; show("lapdin"); requestAnimationFrame(() => $("#lapEd").scrollIntoView({ behavior: "smooth", block: "start" })); }
  if (a === "doc") await lapDownload(l);
  if (a === "prev") lapPreview(l);
  if (a === "del"){
    if (!confirm(`Hapus laporan perjalanan dinas "${l.kegiatan}" (${l.nama})?\nFoto dokumentasinya ikut dihapus.`)) return;
    for (const f of l.foto) if (f.w) void fetch(lapFotoUrl(l, f), { method: "DELETE" });
    lapDB = lapDB.filter(x => x !== l); if (lapCur === l._id) lapCur = null; lapSave(); renderLapList(); toast("Laporan dihapus.");
  }
});
$("#lapEd").addEventListener("input", e => {
  const l = lapGet(lapCur), t = tg(e); if (!l) return;
  if (!lapCanEdit(l)){ renderLapEd(); return; }
  const hi = t.closest<HTMLElement>("[data-hi]")?.dataset.hi, hk = t.dataset.lh as "judul" | "isi" | undefined;   // tanggal tidak bisa diubah
  if (hi != null && (hk === "judul" || hk === "isi")){ l.hari[+hi][hk] = t.value; lapTouch(l);
    if (hk === "isi") (t as unknown as HTMLTextAreaElement).rows = Math.min(16, Math.max(4, t.value.split("\n").length + 1));
    return; }
  const fi0 = t.closest<HTMLElement>("[data-fi]")?.dataset.fi, fk = t.dataset.lc as "cap" | "tgl" | undefined;
  if (fi0 != null && fk){ l.foto[+fi0][fk] = t.value; lapTouch(l); }
});
$("#lapEd").addEventListener("change", async e => {
  const l = lapGet(lapCur), t = tg(e); if (!l) return;
  if (!t.hasAttribute("data-lfile") || !lapCanEdit(l)) return;
  const f = l.foto[+(t.closest<HTMLElement>("[data-fi]")?.dataset.fi ?? -1)], file = t.files?.[0]; if (!f || !file) return;
  const box = t.closest<HTMLElement>(".lp-img"); box?.classList.add("busy");
  try{
    const p = await lapPrepFoto(file);
    const r = await fetch(lapFotoUrl(l, f), { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: p.blob });
    if (r.status === 401){ gcToLogin(); return; }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "HTTP " + r.status);
    f.w = p.w; f.h = p.h; f.v = Date.now(); lapTouch(l); renderLapEd(); renderLapList();
  }catch(err){ console.error(err); toast("Gagal mengunggah foto: " + (err as Error).message, "err"); box?.classList.remove("busy"); }
});
$("#lapEd").addEventListener("click", async e => {
  const l = lapGet(lapCur), a = tg(e).closest<HTMLElement>("[data-le]")?.dataset.le; if (!l || !a) return;
  const hi = +(tg(e).closest<HTMLElement>("[data-hi]")?.dataset.hi ?? -1), fx = +(tg(e).closest<HTMLElement>("[data-fi]")?.dataset.fi ?? -1);
  if (a === "close"){ lapSave(); lapCur = null; renderLap(); return; }
  if (a === "doc"){ lapSave(); await lapDownload(l); return; }
  if (a === "prev"){ lapPreview(l); return; }
  if (a === "save"){ await lapSaveNow(); return; }
  if (a === "lock"){ if (!rbGate("lapdin", "approve", "kunci laporan")) return;
    if (l.kunci){ if (!confirm(`Buka kunci laporan ini? Laporan bisa diubah lagi.`)) return; delete l.kunci; toast("Kunci laporan dibuka.", "ok"); }
    else { if (!confirm(`Kunci laporan "${l.kegiatan}" (${l.nama})?\nSetelah dikunci laporan tidak bisa diubah sampai dibuka lagi oleh yang berhak.`)) return; l.kunci = { oleh: GC_USER.username, tgl: new Date().toLocaleString("id-ID") }; toast("Laporan dikunci.", "ok"); }
    lapTouch(l); lapSave(); renderLap(); return; }
  if (!lapCanEdit(l)) return;
  if (a === "undo"){ const k = l._id + "|" + hi, v = lapUndo.get(k); if (v == null || !l.hari[hi]) return; l.hari[hi].isi = v; lapUndo.delete(k); lapTouch(l); renderLapEd(); return; }
  if (a === "gem" && l.hari[hi]){ const h = l.hari[hi];
    void aiGemRun(l._id + "|" + hi, { jenis: "lapdin", bagian: `Uraian kegiatan hari ${lapHariTxt(h.tgl)}${h.judul ? " — " + h.judul : ""}`, teks: h.isi,
      konteks: [`Kegiatan: ${l.kegiatan}`, `Tujuan: ${l.tujuan}`, `Tanggal kegiatan: ${l.tglKeg}`, l.tim ? `Laporan KOLEKTIF ${l.tim.length} petugas — sudut pandang "kami"` : `Pelaksana: ${l.nama} — sudut pandang "saya"`].join("\n") }, renderLapEd); return; }
  if (a === "gemx"){ aiGemDB.delete(l._id + "|" + hi); renderLapEd(); return; }
  if ((a === "gempakai" || a === "saranins") && l.hari[hi]){ const g = aiGemDB.get(l._id + "|" + hi), h = l.hari[hi]; if (!g) return;
    const baru = a === "gempakai" ? g.versi : g.items?.[+(tg(e).closest<HTMLElement>("[data-si]")?.dataset.si ?? -1)]?.contoh; if (!baru) return;
    lapUndo.set(l._id + "|" + hi, h.isi); h.isi = a === "gempakai" ? baru : aiSisip(h.isi, baru); if (a === "gempakai") aiGemDB.delete(l._id + "|" + hi);
    lapTouch(l); renderLapEd(); toast(a === "gempakai" ? "Uraian diganti versi Gemini — periksa lagi; Urungkan bila tidak sesuai." : "Contoh disisipkan di akhir uraian — sesuaikan bagian [ … ]; Urungkan bila tidak sesuai.", "ok"); return; }
  if (a === "addfoto"){ if (l.foto.length >= LAP_MAXFOTO) return; l.foto.push({ id: newId(), cap: "", tgl: "" }); }
  else if (a === "unfoto" || a === "delfoto"){ const f = l.foto[fx]; if (!f) return;
    if (a === "delfoto" && (f.w || f.cap.trim()) && !confirm(`Hapus Dokumentasi ${fx + 1}?`)) return;
    if (f.w){ void fetch(lapFotoUrl(l, f), { method: "DELETE" }); delete f.w; delete f.h; delete f.v; }
    if (a === "delfoto") l.foto.splice(fx, 1); }
  else return;
  lapTouch(l); renderLapEd(); renderLapList();
});
/** perkecil foto (sisi terpanjang maks. 1600 px, JPEG) di browser sebelum diunggah */
async function lapPrepFoto(file: File): Promise<{ blob: Blob; w: number; h: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); bmp.close();
  const blob = await new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("foto tidak bisa diproses")), "image/jpeg", 0.82));
  return { blob, w, h };
}


/* ---------- pembuatan .docx ---------- */
const RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
interface LapSeg { t: string; b?: boolean }
/** salin rPr dengan tebal dihidupkan / dimatikan (undefined = apa adanya) */
function lapRPr(doc: Document, base: Element | null, bold: boolean | undefined): Element | null {
  if (!base) return null; const rp = base.cloneNode(true) as Element;
  if (bold === undefined) return rp;
  for (const b of kids(rp, "b")) rp.removeChild(b);
  const b = doc.createElementNS(WNS, "w:b"); if (!bold) b.setAttributeNS(WNS, "w:val", "0");
  const rf = kids(rp, "rFonts")[0]; rp.insertBefore(b, rf ? rf.nextSibling : rp.firstChild);
  return rp;
}
/** isi paragraf p dengan potongan teks (baris baru → w:br), memakai format run pertama paragraf itu */
function lapFillP(doc: Document, p: Element, segs: LapSeg[]): void {
  const r0 = kids(p, "r")[0], rp0 = r0 ? kids(r0, "rPr")[0] || null : null;
  for (const r of [...kids(p, "r")]) p.removeChild(r);
  for (const s of segs) s.t.split("\n").forEach((line, i) => {
    const r = doc.createElementNS(WNS, "w:r"), rp = lapRPr(doc, rp0, s.b); if (rp) r.appendChild(rp);
    if (i) r.appendChild(doc.createElementNS(WNS, "w:br"));
    if (line){ const t = doc.createElementNS(WNS, "w:t"); t.setAttribute("xml:space", "preserve"); t.textContent = line; r.appendChild(t); }
    p.appendChild(r);
  });
}
/** isi sel: paragraf pertama saja, paragraf lain dibuang */
function lapFillCell(doc: Document, tc: Element, text: string): void {
  const ps = kids(tc, "p"); if (!ps.length) return;
  for (const p of ps.slice(1)) tc.removeChild(p);
  lapFillP(doc, ps[0], [{ t: text }]);
}
/** uraian satu hari → paragraf-paragraf sel kanan */
function lapIsiParas(doc: Document, h: LapHari, P: { judul: Element; isi: Element; sub: Element; bul: Element }): Element[] {
  const out: Element[] = [], mk = (proto: Element, segs: LapSeg[]): void => { const p = proto.cloneNode(true) as Element; lapFillP(doc, p, segs); out.push(p); };
  if (h.judul.trim()) mk(P.judul, [{ t: h.judul.trim() }]);
  for (const raw of h.isi.split(/\r?\n/)){
    const s = raw.trim(); if (!s) continue;
    const m = s.match(/^[-•*]\s*(.+)$/);
    if (m){ const t = m[1], k = t.indexOf(":");
      mk(P.bul, k > 0 && k <= 80 ? [{ t: "• ", b: false }, { t: t.slice(0, k + 1) + " ", b: true }, { t: t.slice(k + 1).trim(), b: false }] : [{ t: "• ", b: false }, { t: t, b: false }]); }
    else if (/^\d+[.)]\s+\S/.test(s)) mk(P.sub, [{ t: s }]);
    else mk(P.isi, [{ t: s }]);
  }
  if (!out.length) mk(P.isi, [{ t: "" }]);
  return out;
}
/** pembuat elemen WordprocessingML kecil untuk tabel buatan sendiri */
function lapW(doc: Document) {
  const W = (n: string, a: Record<string, string> = {}, ...ch: (Element | null)[]): Element => { const e = doc.createElementNS(WNS, "w:" + n); for (const [k, v] of Object.entries(a)) e.setAttributeNS(WNS, "w:" + k, v); for (const c of ch) if (c) e.appendChild(c); return e; };
  const run = (t: string, b = false, u = false, sz = "20"): Element => { const tx = W("t"); tx.setAttribute("xml:space", "preserve"); tx.textContent = t; return W("r", {}, W("rPr", {}, sz ? W("rFonts", { ascii: "Times New Roman", hAnsi: "Times New Roman" }) : null, b ? W("b") : null, u ? W("u", { val: "single" }) : null, sz ? W("sz", { val: sz }) : null), tx); };   // sz "" = huruf & ukuran ikut gaya dokumen
  const par = (t: string, jc = "left", b = false, u = false, sz = "20"): Element => W("p", {}, W("pPr", {}, W("spacing", { before: "0", after: "0", line: "264", lineRule: "auto" }), W("jc", { val: jc })), run(t, b, u, sz));
  return { W, run, par };
}
type LapZip = Awaited<ReturnType<typeof JSZip.loadAsync>>;
/** penyemat foto dokumentasi ke paket .docx: gambar inline pertama template (logo kop) jadi cetakan <w:drawing>; done() menulis relasi & jenis isi */
async function lapFotoKit(zip: LapZip, doc: Document, l: LapDin) {
  const drawProto = doc.getElementsByTagNameNS(WNS, "drawing")[0] || null;
  let rels = await zip.file("word/_rels/document.xml.rels")!.async("string"), ctypes = await zip.file("[Content_Types].xml")!.async("string");
  /** run berisi foto ke-k, dimuat dalam kotak maxCx × maxCy EMU (914400 per inci); null bila foto tak bisa diambil */
  const img = async (k: number, f: LapFoto, maxCx: number, maxCy: number): Promise<Element | null> => {
    if (!drawProto || !f.w || !f.h) return null;
    const buf = await fetch(lapFotoUrl(l, f)).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null); if (!buf) return null;
    const rid = `rIdLap${k + 1}`, file = `media/lapdin${k + 1}.jpeg`; zip.file("word/" + file, buf);
    rels = rels.replace("</Relationships>", `<Relationship Id="${rid}" Type="${RNS}/image" Target="${file}"/></Relationships>`);
    const sc = Math.min(maxCx / f.w, maxCy / f.h), cx = Math.round(f.w * sc), cy = Math.round(f.h * sc);
    const dr = drawProto.cloneNode(true) as Element;
    for (const el of [...dr.getElementsByTagName("*")]){
      if (el.localName === "extent" || (el.localName === "ext" && (el.parentNode as Element | null)?.localName === "xfrm")){ el.setAttribute("cx", String(cx)); el.setAttribute("cy", String(cy)); }
      if (el.localName === "docPr" || el.localName === "cNvPr"){ el.setAttribute("id", String(100 + k)); el.setAttribute("name", `Dokumentasi ${k + 1}`); }
      if (el.localName === "blip") el.setAttributeNS(RNS, "r:embed", rid);
    }
    const r = doc.createElementNS(WNS, "w:r"); r.appendChild(dr); return r;
  };
  const done = (): void => {
    if (!/Extension="jpeg"/i.test(ctypes)) ctypes = ctypes.replace("<Default ", `<Default Extension="jpeg" ContentType="image/jpeg"/><Default `);
    zip.file("word/_rels/document.xml.rels", rels); zip.file("[Content_Types].xml", ctypes);
  };
  return { img, done };
}
const lapDocOpen = async (b64: string) => { const zip = await JSZip.loadAsync(b64, { base64: true }), doc = new DOMParser().parseFromString(await zip.file("word/document.xml")!.async("string"), "application/xml"); return { zip, doc, body: doc.getElementsByTagNameNS(WNS, "body")[0] }; };
const lapDocBlob = async (zip: LapZip, doc: Document): Promise<Blob> => { a4Fit(doc, await a4Hdr(zip)); zip.file("word/document.xml", xmlOut(doc)); return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }); };
const lapCapTxt = (k: number, f: LapFoto): string => `Dokumentasi ${k + 1}${f.cap.trim() ? ": " + f.cap.trim() : ""}${f.tgl.trim() ? "\n(" + f.tgl.trim() + ")" : ""}`;
/** paragraf teks pertama sebelum elemen x (judul seksi) */
const lapPrevHead = (x: Node | null): Element | null => { for (let n = x?.previousSibling; n; n = n.previousSibling) if (isEl(n) && n.localName === "p" && cellText(n)) return n; return null; };
/** laporan kolektif = lebih dari satu petugas berbeda (ST Terlampir) */
const lapKolektif = (l: LapDin): boolean => lapDedup(l.tim || []).length > 1;
/** satu template per jenis laporan: kolektif → layout "SPJ Konsul dan Rekon", perorangan → layout "Laporan Perjalanan Dinas KONSER" */
function buildLap(l: LapDin): Promise<Blob> { return lapKolektif(l) ? buildLapKol(l) : buildLapInd(l); }

/** laporan perorangan (1 petugas) — template laporan_perjalanan.docx: identitas 6 baris + tanda tangan kanan, uraian 2 kolom, dokumentasi 2 × n kotak */
async function buildLapInd(l: LapDin): Promise<Blob> {
  const { zip, doc, body } = await lapDocOpen(tplOf("lapdin")), [tInfo, tUra, tDok] = kids(body, "tbl");
  if (!tInfo || !tUra || !tDok) throw new Error("template laporan perorangan tidak sesuai (butuh 3 tabel)");
  /* 1. identitas: kolom ke-3 menurut label; kolom ke-4 = tempat/tanggal (baris 1) dan nama penanda tangan (baris terakhir) */
  const R = kids(tInfo, "tr"), lab = (tr: Element): string => cellText(kids(tr, "tc")[0] || tr).replace(/\s+/g, " ").trim().toLowerCase();
  const val: Record<string, string> = { "nama": l.nama, "no. st": l.noSt, "tanggal st": l.tglSt, "kegiatan": l.kegiatan, "tujuan": l.tujuan, "tanggal kegiatan": l.tglKeg };
  for (const tr of R){ const k = lab(tr), c = kids(tr, "tc")[2]; if (c && k in val) lapFillCell(doc, c, val[k]); }
  const c03 = kids(R[0], "tc")[3], cL3 = kids(R[R.length - 1], "tc")[3];
  if (c03) lapFillCell(doc, c03, `${l.tempat}, ${l.tgl}`);
  if (cL3){ lapFillCell(doc, cL3, l.nama);
    if (l.nip){ const p = kids(cL3, "p")[0].cloneNode(true) as Element; lapFillP(doc, p, [{ t: lapNipTxt(l.nip), b: false }]); cL3.appendChild(p); } }   // NIP / Sobat ID di bawah nama
  /* tata letak tetap: lebar kolom dari tblGrid template, rata atas, padding seragam; blok tanda tangan tetap di kolom kanan di bawah tanggal laporan */
  const gc = kids(kids(tInfo, "tblGrid")[0], "gridCol"), gw = gc.map(g => +(g.getAttributeNS(WNS, "w") || 0));
  if (gw.length === 4){ const tot = gw.reduce((a, b) => a + b, 0), sig = Math.round(tot * 0.45); gw[2] = tot - gw[0] - gw[1] - sig; gw[3] = sig; gc.forEach((g, i) => g.setAttributeNS(WNS, "w:w", String(gw[i]))); }   // kolom tanda tangan 45% lebar tabel
  lapTblFix(doc, tInfo, gw.reduce((a, b) => a + b, 0));
  for (const tr of R){ let gi = 0; for (const tc of kids(tr, "tc")){ const sp = +(kids(kids(tc, "tcPr")[0] || tc, "gridSpan")[0]?.getAttributeNS(WNS, "val") || 1); lapTcFix(doc, tc, gw.slice(gi, gi + sp).reduce((a, b) => a + b, 0)); gi += sp; } }
  /* 2. uraian: baris contoh (ke-3 dan ke-4) dipakai sebagai cetakan gaya paragraf, lalu dibuang */
  const U = kids(tUra, "tr"), cA = kids(U[2], "tc")[1], cB = U[3] ? kids(U[3], "tc")[1] : cA;
  const pA = kids(cA, "p"), pB = kids(cB, "p");
  const P = { judul: pA[0], isi: pA[1] || pA[0], sub: pB.find(p => /^\d+\.\s/.test(cellText(p))) || pA[0], bul: pB.find(p => /^•/.test(cellText(p))) || pA[1] || pA[0] };
  for (const k of Object.keys(P) as (keyof typeof P)[]) P[k] = P[k].cloneNode(true) as Element;
  const rowProto = U[2].cloneNode(true) as Element;
  for (const tr of U.slice(2)) tUra.removeChild(tr);
  for (const h of l.hari){
    const tr = rowProto.cloneNode(true) as Element, [t0, t1] = kids(tr, "tc");
    lapFillCell(doc, t0, lapHariTxt(h.tgl).replace(", ", ",\n"));
    for (const p of kids(t1, "p")) t1.removeChild(p);
    for (const p of lapIsiParas(doc, h, P)) t1.appendChild(p);
    tUra.appendChild(tr);
  }
  /* 3. dokumentasi: 2 kotak per baris; tanpa foto → judul lampiran & tabelnya dibuang */
  const judulDok = lapPrevHead(tDok);
  if (!l.foto.length){ body.removeChild(tDok); if (judulDok && /dokumentasi/i.test(cellText(judulDok))) body.removeChild(judulDok); }
  else {
    const D = kids(tDok, "tr"), dRow = D[0].cloneNode(true) as Element, kit = await lapFotoKit(zip, doc, l);
    for (const tr of D) tDok.removeChild(tr);
    for (let i = 0; i < l.foto.length; i += 2){
      const tr = dRow.cloneNode(true) as Element, tcs = kids(tr, "tc");
      for (let j = 0; j < 2; j++){
        const tc = tcs[j]; if (!tc) continue; const k = i + j, f = l.foto[k], ps = kids(tc, "p");
        if (!f){ for (const p of ps) lapFillP(doc, p, [{ t: "" }]); continue; }
        lapFillP(doc, ps[1] || ps[0], [{ t: lapCapTxt(k, f) }]);
        /* lebar sel 4730 dxa − margin 200 → ±3,1 inci; tinggi maks. 2,3 inci. Tanpa foto: tulisan "[Tempelkan Foto …]" tetap */
        const r = await kit.img(k, f, 2876550, 2103120); if (!r) continue;
        const p0 = ps[0]; for (const x of [...kids(p0, "r")]) p0.removeChild(x); p0.appendChild(r);
      }
      tDok.appendChild(tr);
    }
    kit.done();
  }
  return lapDocBlob(zip, doc);
}

/* ---------- tata letak tabel .docx (setara CSS: table-layout fixed, colgroup, padding 4px 6px, vertical-align top) ---------- */
const LAP_PAD = { tb: "60", lr: "90" };   // 4px ≈ 60 dxa, 6px ≈ 90 dxa
/** ganti / sisipkan anak bernama `name` di `parent` (urutan skema dijaga lewat `before`: daftar nama anak yang harus berada sesudahnya) */
function lapPut(parent: Element, el: Element, before: string[] = []): void {
  const old = kids(parent, el.localName)[0]; if (old){ parent.replaceChild(el, old); return; }
  const nx = [...parent.childNodes].find(n => isEl(n) && before.includes(n.localName)) || null; parent.insertBefore(el, nx);
}
/** tblPr: lebar tetap, tata letak fixed, padding sel seragam */
function lapTblFix(doc: Document, tbl: Element, w: number): void {
  const { W } = lapW(doc), tp = kids(tbl, "tblPr")[0] || tbl.insertBefore(W("tblPr"), tbl.firstChild);
  lapPut(tp, W("tblW", { w: String(w), type: "dxa" }), ["jc", "tblCellSpacing", "tblInd", "tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook"]);
  lapPut(tp, W("tblLayout", { type: "fixed" }), ["tblCellMar", "tblLook"]);
  lapPut(tp, W("tblCellMar", {}, W("top", { w: LAP_PAD.tb, type: "dxa" }), W("left", { w: LAP_PAD.lr, type: "dxa" }), W("bottom", { w: LAP_PAD.tb, type: "dxa" }), W("right", { w: LAP_PAD.lr, type: "dxa" })), ["tblLook"]);
  for (const tr of kids(tbl, "tr")) for (const x of kids(tr, "tblPrEx")) tr.removeChild(x);   // pengecualian per baris (padding lama) dibuang
}
/** tcPr: lebar sel + rata atas */
function lapTcFix(doc: Document, tc: Element, w: number): void {
  const { W } = lapW(doc), pr = kids(tc, "tcPr")[0] || tc.insertBefore(W("tcPr"), tc.firstChild);
  lapPut(pr, W("tcW", { w: String(w), type: "dxa" }), ["gridSpan", "hMerge", "vMerge", "tcBorders", "shd", "noWrap", "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark"]);
  lapPut(pr, W("vAlign", { val: "top" }), ["hideMark"]);
}
/** golongan / unit petugas dari Pegawai & Mitra: "Pangkat / Gol." untuk pegawai, "Mitra Statistik" untuk mitra */
function lapGol(x: LapTim): string {
  const p = pegMap()[x.peg]; if (!p) return "-";
  if (isMitra(p)) return "Mitra Statistik";
  const v = (s?: string): string => { const t = String(s || "").trim(); return /^-*$/.test(t) ? "" : t; };
  return [v(p.pangkat), v(p.gol)].filter(Boolean).join(" / ") || "-";
}
const lapNipTxt = (nip: string): string => !nip ? "" : /^sobat/i.test(nip) ? nip : "NIP. " + nip;
/** daftar pelaksana (ST Terlampir): No · Nama · NIP / Sobat ID · Jabatan · Golongan / Unit — judul kolom berulang tiap halaman, baris tidak terpotong */
function lapTimTbl(doc: Document, tim: LapTim[], tw: number, ind: string): Element {
  const { W, par } = lapW(doc), widths = [520, 2700, 2350, 2203, tw - 7773], bd = (n: string) => W(n, { val: "single", sz: "4", space: "0", color: "auto" });
  const cell = (w: number, p: Element, head = false): Element => W("tc", {}, W("tcPr", {}, W("tcW", { w: String(w), type: "dxa" }), head ? W("shd", { val: "clear", color: "auto", fill: "D9D9D9" }) : null, W("vAlign", { val: head ? "center" : "top" })), p);
  const tbl = W("tbl", {}, W("tblPr", {}, W("tblW", { w: String(tw), type: "dxa" }), W("tblInd", { w: ind, type: "dxa" }), W("tblBorders", {}, ...["top", "left", "bottom", "right", "insideH", "insideV"].map(bd)), W("tblLayout", { type: "fixed" }),
      W("tblCellMar", {}, W("top", { w: LAP_PAD.tb, type: "dxa" }), W("left", { w: LAP_PAD.lr, type: "dxa" }), W("bottom", { w: LAP_PAD.tb, type: "dxa" }), W("right", { w: LAP_PAD.lr, type: "dxa" }))),
    W("tblGrid", {}, ...widths.map(w => W("gridCol", { w: String(w) }))));
  tbl.appendChild(W("tr", {}, W("trPr", {}, W("cantSplit"), W("tblHeader")), ...["No", "Nama", "NIP / Sobat ID", "Jabatan", "Golongan / Unit"].map((h, i) => cell(widths[i], par(h, "center", true, false, ""), true))));
  tim.forEach((x, i) => tbl.appendChild(W("tr", {}, W("trPr", {}, W("cantSplit")),
    cell(widths[0], par(`${i + 1}.`, "center", false, false, "")), cell(widths[1], par(x.nama, "left", false, false, "")), cell(widths[2], par(x.nip || "-", "left", false, false, "")),
    cell(widths[3], par(x.jabatan || "-", "left", false, false, "")), cell(widths[4], par(lapGol(x), "left", false, false, "")))));
  return tbl;
}
/** blok tanda tangan kolektif: tabel 2 kolom tanpa garis (50% per sel); baris pertama = tempat, tanggal & "Pelaksana Perjalanan Dinas,";
    tiap sel petugas = ruang tanda tangan 60px (900 dxa), nama tebal bergaris bawah, NIP / Sobat ID; baris tidak terpotong antarhalaman */
function lapTtdTbl(doc: Document, tim: LapTim[], tw: number, ind: string, tempatTgl: string): Element {
  const { W, par } = lapW(doc), cw = Math.floor(tw / 2), none = (n: string) => W(n, { val: "nil" });
  const keep = (p: Element): Element => { kids(p, "pPr")[0]?.insertBefore(W("keepNext"), kids(p, "pPr")[0].firstChild); return p; };
  const space = (): Element => W("p", {}, W("pPr", {}, W("keepNext"), W("spacing", { before: "0", after: "0", line: "900", lineRule: "exact" })));
  const tc = (span: number, ...ps: Element[]): Element => W("tc", {}, W("tcPr", {}, W("tcW", { w: String(cw * span), type: "dxa" }), span > 1 ? W("gridSpan", { val: String(span) }) : null, W("vAlign", { val: "top" })), ...ps);
  const slot = (x: LapTim, span: number): Element => tc(span, space(), keep(par(x.nama, "center", true, true, "")), par(lapNipTxt(x.nip), "center", false, false, ""));
  const tbl = W("tbl", {}, W("tblPr", {}, W("tblW", { w: String(cw * 2), type: "dxa" }), W("tblInd", { w: ind, type: "dxa" }), W("tblBorders", {}, ...["top", "left", "bottom", "right", "insideH", "insideV"].map(none)), W("tblLayout", { type: "fixed" }),
      W("tblCellMar", {}, W("top", { w: LAP_PAD.tb, type: "dxa" }), W("left", { w: LAP_PAD.lr, type: "dxa" }), W("bottom", { w: LAP_PAD.tb, type: "dxa" }), W("right", { w: LAP_PAD.lr, type: "dxa" }))),
    W("tblGrid", {}, W("gridCol", { w: String(cw) }), W("gridCol", { w: String(cw) })));
  tbl.appendChild(W("tr", {}, W("trPr", {}, W("cantSplit")), tc(2, keep(par(tempatTgl, "center", false, false, "")), keep(par("Pelaksana Perjalanan Dinas,", "center", false, false, "")))));
  for (let i = 0; i < tim.length; i += 2){
    const a = tim[i], b = tim[i + 1];
    tbl.appendChild(W("tr", {}, W("trPr", {}, W("cantSplit")), ...(b ? [slot(a, 1), slot(b, 1)] : [slot(a, 2)])));   // petugas ganjil terakhir: di tengah
  }
  return tbl;
}

/** laporan kolektif (ST Terlampir) — template laporan_perjalanan_kolektif.docx ("SPJ Konsul dan Rekon"):
    tabel identitas 3 kolom (Nama = Terlampir, No./Tanggal ST, Kegiatan, Tanggal Kegiatan) → tabel Daftar Pelaksana bernomor →
    uraian (baris tanggal berarsir + baris isi) → blok tanda tangan 2 kolom → dokumentasi foto 2 per baris */
async function buildLapKol(l: LapDin): Promise<Blob> {
  const { zip, doc, body } = await lapDocOpen(tplOf("lapdinKol")), [tInfo, tUra] = kids(body, "tbl"), tim = lapDedup(l.tim || []);
  if (!tInfo || !tUra || kids(tInfo, "tr").length < 5 || kids(tUra, "tr").length < 4) throw new Error("template laporan kolektif tidak sesuai (butuh tabel identitas 5 baris & tabel uraian)");
  const { W } = lapW(doc), lab = (tr: Element): string => cellText(kids(tr, "tc")[0] || tr).replace(/\s+/g, " ").trim().toLowerCase();
  const TW = 9573, ind = kids(kids(tInfo, "tblPr")[0], "tblInd")[0]?.getAttributeNS(WNS, "w") || "0", wL = [1443, 240, TW - 1683];
  /* 1. identitas: kolom tanda tangan (4–5) dibuang → 3 kolom lebar tetap, rata atas, padding seragam */
  lapTblFix(doc, tInfo, TW);
  const grid = kids(tInfo, "tblGrid")[0]; for (const g of kids(grid, "gridCol")) grid.removeChild(g); for (const w of wL) grid.appendChild(W("gridCol", { w: String(w) }));
  for (const tr of kids(tInfo, "tr")){
    for (const tc of kids(tr, "tc").slice(3)) tr.removeChild(tc);
    for (const pr of kids(tr, "trPr")) for (const h of kids(pr, "trHeight")) pr.removeChild(h);
    kids(tr, "tc").forEach((tc, i) => { lapTcFix(doc, tc, wL[i]); if (i === 2) for (const b of kids(tc, "tcPr").flatMap(x => kids(x, "tcBorders"))) for (const r of kids(b, "right")) b.removeChild(r); });
  }
  const R0 = kids(tInfo, "tr"), cNama = kids(R0[0], "tc")[2], pN = kids(cNama, "p")[0];
  for (const p of kids(cNama, "p").slice(1)) cNama.removeChild(p);
  for (const pp of kids(pN, "pPr")) for (const n of ["pStyle", "numPr", "ind"]) for (const x of kids(pp, n)) pp.removeChild(x);   // bukan daftar bernomor lagi
  lapFillP(doc, pN, [{ t: `Terlampir (${tim.length} orang, lihat Daftar Pelaksana Perjalanan Dinas)` }]);
  const keg = l.tujuan.trim() && !acNorm(l.kegiatan).includes(acNorm(l.tujuan)) ? `${l.kegiatan} di ${l.tujuan}` : l.kegiatan;
  const val: Record<string, string> = { "no. st": l.noSt, "tanggal st": l.tglSt, "kegiatan": keg, "tujuan": l.tujuan, "tanggal kegiatan": l.tglKeg };
  for (const tr of R0.slice(1)){ const k = lab(tr), c = kids(tr, "tc")[2]; if (c && k in val) lapFillCell(doc, c, val[k]); }
  /* 1b. daftar pelaksana bernomor, tepat setelah tabel identitas */
  const hTim = W("p", {}, W("pPr", {}, W("keepNext"), W("spacing", { before: "240", after: "120" })), lapW(doc).run("Daftar Pelaksana Perjalanan Dinas", true, false, ""));
  tInfo.parentNode!.insertBefore(hTim, tInfo.nextSibling); hTim.parentNode!.insertBefore(lapTimTbl(doc, tim, TW, ind), hTim.nextSibling);
  /* 2. uraian: baris contoh tanggal (berarsir) & isi jadi cetakan, semua baris contoh dibuang */
  const blank = (tc: Element): void => lapFillCell(doc, tc, "");
  const U = kids(tUra, "tr"), rowTgl = U[2].cloneNode(true) as Element, rowIsi = U[3].cloneNode(true) as Element;
  const pI = kids(kids(rowIsi, "tc")[1], "p")[0].cloneNode(true) as Element, P = { judul: pI, isi: pI, sub: pI, bul: pI };
  for (const tr of U.slice(2)) tUra.removeChild(tr);
  for (const h of l.hari){
    const a = rowTgl.cloneNode(true) as Element; lapFillCell(doc, kids(a, "tc")[0], lapHariTxt(h.tgl)); tUra.appendChild(a);
    const b = rowIsi.cloneNode(true) as Element, [b0, b1] = kids(b, "tc"); blank(b0);
    for (const p of kids(b1, "p")) b1.removeChild(p);
    for (const p of lapIsiParas(doc, h, P)) b1.appendChild(p);
    tUra.appendChild(b);
  }
  /* 2b. tanda tangan pelaksana: setelah uraian, sebelum dokumentasi */
  if (tim.length){ const sp = W("p", {}, W("pPr", {}, W("keepNext"), W("spacing", { before: "0", after: "0" }))), tt = lapTtdTbl(doc, tim, TW, ind, `${l.tempat}, ${l.tgl}`);
    tUra.parentNode!.insertBefore(sp, tUra.nextSibling); sp.parentNode!.insertBefore(tt, sp.nextSibling); }
  /* 3. dokumentasi: tabel tanpa garis, 2 foto per baris + keterangan; tanpa foto → judul "Lampiran Dokumentasi" dibuang */
  const hd = kids(body, "p").find(p => /lampiran dokumentasi/i.test(cellText(p))) || null;
  if (!l.foto.length){ if (hd) body.removeChild(hd); }
  else if (hd){
    const kit = await lapFotoKit(zip, doc, l), { W } = lapW(doc), none = (n: string) => W(n, { val: "nil" }), cw = 4513;
    const tbl = W("tbl", {}, W("tblPr", {}, W("tblW", { w: String(cw * 2), type: "dxa" }), W("jc", { val: "center" }), W("tblBorders", {}, ...["top", "left", "bottom", "right", "insideH", "insideV"].map(none)), W("tblLayout", { type: "fixed" })),
      W("tblGrid", {}, W("gridCol", { w: String(cw) }), W("gridCol", { w: String(cw) })));
    const para = (t: string): Element => { const p = hd.cloneNode(true) as Element; lapFillP(doc, p, [{ t, b: false }]); return p; };
    for (let i = 0; i < l.foto.length; i += 2){
      const tr = W("tr", {}, W("trPr", {}, W("cantSplit")));
      for (let j = 0; j < 2; j++){
        const k = i + j, f = l.foto[k], ps: Element[] = [];
        if (f){ const pi = para(""), r = await kit.img(k, f, 2738000, 2103120); if (r){ for (const x of [...kids(pi, "r")]) pi.removeChild(x); pi.appendChild(r); } else lapFillP(doc, pi, [{ t: "[Tempelkan Foto Dokumentasi di Sini]", b: false }]); ps.push(pi, para(lapCapTxt(k, f))); }
        else ps.push(para(""));
        tr.appendChild(W("tc", {}, W("tcPr", {}, W("tcW", { w: String(cw), type: "dxa" }), W("tcMar", {}, W("top", { w: "80", type: "dxa" }), W("bottom", { w: "120", type: "dxa" })), W("vAlign", { val: "top" })), ...ps));
      }
      tbl.appendChild(tr);
    }
    const nx = hd.nextSibling && isEl(hd.nextSibling) && (hd.nextSibling as Element).localName === "p" && !cellText(hd.nextSibling as Element) ? hd.nextSibling : hd;
    body.insertBefore(tbl, nx.nextSibling);
    kit.done();
  }
  return lapDocBlob(zip, doc);
}
const lapFile = (l: LapDin): string => `Laporan Perjalanan Dinas - ${lapNamaTim(l)} - ${l.kegiatan || l.noSt}`.replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150) + ".docx";
/** pratinjau .docx laporan (sama dengan unduhan) */
/** sebelum pratinjau/unduh: ringkasan & tanggal laporan disamakan dulu dengan ST terbaru (laporan terkunci tidak diubah) */
function lapFresh(l: LapDin): void { const rec = records.find(r => r._id === l.recId); if (rec && lapCanEdit(l)) lapSyncRec(l, rec); }
function lapPreview(l: LapDin): void { lapFresh(l); lapSave(); openDocPreview(`Pratinjau · Laporan Perjalanan Dinas ${lapNamaTim(l)}`, () => buildLap(l), lapFile(l), "Dokumen lengkap dengan tanda tangan · sama dengan berkas unduhan"); }
/** simpan sekarang dan tunggu konfirmasi server (biasanya tersimpan otomatis ±1 detik setelah mengetik) */
async function lapSaveNow(): Promise<void> {
  lapSave(); const btn = $<HTMLButtonElement>('#lapEd [data-le="save"]'); if (btn){ btn.disabled = true; btn.lastChild!.textContent = " Menyimpan…"; }
  const ok = await Remote.idle();
  toast(ok ? "Laporan tersimpan di server." : "Belum tersimpan — server tidak terjangkau; akan dicoba lagi otomatis.", ok ? "ok" : "err");
  if (btn?.isConnected){ btn.disabled = false; btn.lastChild!.textContent = " Simpan"; }
}
async function lapDownload(l: LapDin): Promise<void> {
  lapFresh(l);
  try{ download(await buildLap(l), lapFile(l)); toast("Laporan perjalanan dinas diunduh.", "ok"); }
  catch(err){ console.error(err); toast("Gagal membuat laporan: " + (err as Error).message, "err"); }
}
