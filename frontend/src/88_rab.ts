/* ================= RENCANA · RAB (Rencana Anggaran Biaya) =================
   RAB disimpan per tahun anggaran bersama RPD/TUP/Revisi (st.rab.<tahun>).
   Setiap RAB terikat pada satu MAK/RO; setiap baris dibebankan ke satu detil POK di RO itu, dibatasi menurut akun.
   Biaya perjalanan dihitung dengan aturan yang sama dengan Surat Tugas (SK transport kampung, uang harian, inap).
   Kebutuhan melebihi pagu detil → otomatis tercatat di Permintaan Revisi. Perjadin bisa langsung dijadikan Surat Tugas Kolektif. */
const RAB_BAHAN = ["521211", "522191", "521219", "521811"];
interface RabSecDef { id: RabSec; n: string; trip: boolean; /** bagian milik menu mana (kosong = RAB PPIS, "semua" = RAB PPIS & Belanja Dukman) */ mode?: "ppis" | "dukman" | "semua"; jenis?: "Lokal" | "Remote"; /** jenis dikunci oleh judul bagian (Lokal / Remote); kosong = boleh dipilih */ fix?: "Lokal" | "Remote"; peran: RabPeran[] }
const RAB_SECS: RabSecDef[] = [
  { id: "honor", n: "Belanja Honor", trip: false, peran: [] },
  /* Pelatihan Petugas & Belanja Bahan digabung jadi satu bagian (data lama bagian "pel" dipindah otomatis, lihat rabMigrate) */
  { id: "bahan", n: "Pelatihan & Bahan", trip: false, peran: [] },
  { id: "pemut", n: "Perjadin Pemutakhiran", trip: true, jenis: "Lokal", peran: ["Pengawas", "Pendata"] },
  { id: "lokal", n: "Perjadin Lokal", trip: true, jenis: "Lokal", fix: "Lokal", peran: ["Pengawas", "Pendata"] },
  { id: "remote", n: "Perjadin Remote", trip: true, jenis: "Remote", fix: "Remote", peran: ["Pengawas", "Pendata"] },
  { id: "sup", n: "Perjadin Supervisi", trip: true, jenis: "Remote", peran: ["Pelaksana", "Pengawas"] },
  { id: "luar", n: "Perjadin Luar Kota", trip: true, jenis: "Remote", peran: ["Pelaksana"] },
  /* Belanja Dukman (RO 2886): lembur (akun 51 uang lembur, 512211), modal (akun 53…), kantor (seluruh akun 52…) */
  { id: "lembur", n: "Belanja Lembur", trip: false, mode: "dukman", peran: [] },
  { id: "modal", n: "Belanja Modal", trip: false, mode: "semua", peran: [] },   // akun 53…, ada di RAB PPIS & Belanja Dukman
  { id: "kantor", n: "Belanja Kantor", trip: false, mode: "dukman", peran: [] },
];
/** bagian RAB untuk menu RAB PPIS / Belanja Dukman */
const rabSecsMode = (m: "ppis" | "dukman"): RabSecDef[] => RAB_SECS.filter(s => s.mode === "semua" || (s.mode || "ppis") === m);
const RAB_DEF = Object.fromEntries(RAB_SECS.map(s => [s.id, s])) as Record<RabSec, RabSecDef>;
/* ---------- Pengaturan › Akun POK tiap bagian RAB (st.rabAkun) ----------
   Dibagi dua: RAB PPIS dan Belanja Dukman (RO 2886) masing-masing punya daftar akun sendiri per bagian.
   Tiap bagian punya daftar akun yang detil POK-nya boleh dipilih di "Dibebankan pada": kode 6 digit (mis. 524111) atau awalan (mis. 524 = semua akun 524…).
   Bawaan mengikuti aturan lama; diubah di Pengaturan, berlaku untuk semua user.
   Format: { ppis: {bagian: [akun]}, dukman: {…} } — format lama (satu daftar untuk semua) disalin ke keduanya. */
type RabAkMode = "ppis" | "dukman";
type RabAkCfg = Partial<Record<RabSec, string[]>>;
const RAB_AKUN0: RabAkCfg = { honor: ["521213"], bahan: [...RAB_BAHAN, "524"], pemut: ["524"], lokal: ["524"], remote: ["524"], sup: ["524"], luar: ["524111"], lembur: ["512211"], modal: ["53"], kantor: ["52"] };
const RAB_AK_MODE: [RabAkMode, string][] = [["ppis", "RAB PPIS"], ["dukman", "Belanja Dukman"]];
function rabAkunLoad(v: unknown): Record<RabAkMode, RabAkCfg> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (o.ppis || o.dukman) return { ppis: { ...(o.ppis as RabAkCfg || {}) }, dukman: { ...(o.dukman as RabAkCfg || {}) } };
  const flat = o as RabAkCfg; return { ppis: JSON.parse(JSON.stringify(flat)), dukman: JSON.parse(JSON.stringify(flat)) };
}
let rabAkunCfg = rabAkunLoad(LS.get<unknown>("st.rabAkun", {}));
/** mode akun dari RO: RO 2886 → Belanja Dukman, lainnya → RAB PPIS */
const rabAkMoOf = (ro: string): RabAkMode => rabIsDukman(ro) ? "dukman" : "ppis";
const rabAkunOf = (sec: RabSec, m: RabAkMode = rabMode): string[] => rabAkunCfg[m][sec] ?? RAB_AKUN0[sec] ?? [];
const rabAkTxt1 = (x: string): string => x.length < 6 ? x + "…" : x;
/** akun detil POK boleh dipilih di bagian ini (menurut mode PPIS / Dukman) */
const rabAkOk = (sec: RabSec, akun: unknown, m: RabAkMode = rabMode): boolean => { const k = String(akun).trim(); return rabAkunOf(sec, m).some(x => x.length < 6 ? k.startsWith(x) : k === x); };
const rabAkTxt = (sec: RabSec, m: RabAkMode = rabMode): string => { const L = rabAkunOf(sec, m); return L.length ? L.map(rabAkTxt1).join(", ") : "— belum ada akun —"; };
/** tab yang sedang dibuka di Pengaturan */
let rakMode: RabAkMode = "ppis";
/** akun yang bisa dipilih: akun belanja (52…) di RO mode ini pada POK T.A. aktif (bila ada) + yang sudah dipakai / bawaan */
function rabAkunPool(m: RabAkMode): { k: string; n: string }[] {
  const m0 = new Map<string, string>(), all = angPok().akun, mine = all.filter(a => rabAkMoOf(a.ro) === m);
  for (const a of (mine.length ? mine : all)){ const k = String(a.akun).trim(); if (/^5[1-3]/.test(k) && !m0.has(k)) m0.set(k, String(a.nama || "").trim()); }
  for (const s of rabSecsMode(m)) for (const x of [...(RAB_AKUN0[s.id] || []), ...rabAkunOf(s.id, m)]) if (!m0.has(x)) m0.set(x, x.length < 6 ? `semua akun ${x}…` : "");
  return [...m0.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => a.k.localeCompare(b.k));
}
function renderRabAkun(): void {
  const el = document.getElementById("rabAkunSet"); if (!el) return; const m = rakMode, pool = rabAkunPool(m), nm = new Map(pool.map(p => [p.k, p.n])), ro = !canWrite("set");
  const tb = document.getElementById("rabAkunTabs");
  if (tb) tb.innerHTML = RAB_AK_MODE.map(([k, n]) => `<button type="button" role="tab" data-rakm="${k}" class="${k === m ? "on" : ""}" aria-selected="${k === m}">${esc(n)}${Object.keys(rabAkunCfg[k]).length ? "" : ` <span class="muted">· bawaan</span>`}</button>`).join("")
    + `<span class="muted" style="font-size:12.5px">${m === "dukman" ? "Berlaku untuk Belanja Dukman (RO 2886)." : "Berlaku untuk RAB PPIS (semua RO kecuali 2886)."}</span>`;
  el.innerHTML = `<datalist id="rakList">${pool.map(p => `<option value="${esc(p.k)}">${esc(rabAkTxt1(p.k))} ${esc(p.n)}</option>`).join("")}</datalist>`
    + rabSecsMode(m).map(s => { const on = rabAkunOf(s.id, m), cust = !!rabAkunCfg[m][s.id];
      return `<div class="rak-row" data-rak="${s.id}"><div class="rak-n">${esc(s.n)}${cust ? "" : ` <span class="muted">· bawaan</span>`}</div>
        <div class="rak-chips">${on.map(k => `<span class="rak-c" title="${esc(nm.get(k) || "")}">${esc(rabAkTxt1(k))}${ro ? "" : `<button type="button" data-rkx="${esc(k)}" aria-label="Lepas akun ${esc(k)}">×</button>`}</span>`).join("")}
          ${ro ? "" : `<input class="rak-in" data-rkadd list="rakList" inputmode="numeric" maxlength="6" placeholder="+ akun" title="Ketik atau pilih kode akun (6 digit, atau awalan mis. 524), lalu Enter">`}</div>
        ${cust && !ro ? `<button type="button" class="lnk rak-0" data-rak0 title="Kembali ke akun bawaan">↺</button>` : `<span></span>`}</div>`; }).join("");
}
function rabAkunSave(sec: RabSec, list: string[] | null): void {
  const c = rabAkunCfg[rakMode]; if (list) c[sec] = [...new Set(list)].sort(); else delete c[sec];
  if (!LS.set("st.rabAkun", rabAkunCfg)) return; renderRabAkun(); if (typeof renderRab === "function" && document.querySelector("#v-rab.on")) renderRab();
}
function rabAkunAdd(inp: HTMLInputElement): void {
  const box = inp.closest<HTMLElement>("[data-rak]"); if (!box) return; const sec = box.dataset.rak as RabSec, k = inp.value.replace(/\D/g, ""); if (!k) return;
  if (!/^5\d{1,5}$/.test(k)){ toast("Kode akun berupa angka diawali 5, mis. 524119 (6 digit) atau 524 (awalan).", "warn"); return; }
  const cur = rabAkunOf(sec, rakMode); if (cur.includes(k)){ inp.value = ""; return; }
  rabAkunSave(sec, [...cur, k]); document.querySelector<HTMLInputElement>(`#rabAkunSet [data-rak="${sec}"] [data-rkadd]`)?.focus();
}
document.addEventListener("click", e => {
  const t = tg(e).closest<HTMLElement>("#rabAkunTabs [data-rakm]"); if (t){ rakMode = t.dataset.rakm as RabAkMode; renderRabAkun(); return; }
  const box = tg(e).closest<HTMLElement>("#rabAkunSet [data-rak]"); if (!box) return; const sec = box.dataset.rak as RabSec, cur = rabAkunOf(sec, rakMode);
  const x = tg(e).closest<HTMLElement>("[data-rkx]")?.dataset.rkx;
  if (x != null){ const nx = cur.filter(k => k !== x); if (!nx.length) return toast("Minimal satu akun per bagian RAB.", "warn"); rabAkunSave(sec, nx); return; }
  if (tg(e).closest("[data-rak0]")){ rabAkunSave(sec, null); toast(`Akun ${RAB_DEF[sec].n} (${rakMode === "dukman" ? "Belanja Dukman" : "RAB PPIS"}) kembali ke bawaan.`, "ok"); }
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && tg(e).matches?.("#rabAkunSet [data-rkadd]")){ e.preventDefault(); rabAkunAdd(tg(e) as HTMLInputElement); } });
/* memilih dari daftar (datalist) langsung menambah: nilai 6 digit yang ada di daftar */
document.addEventListener("input", e => { const i = tg(e); if (i.matches?.("#rabAkunSet [data-rkadd]") && /^\d{6}$/.test((i as HTMLInputElement).value) && (e as InputEvent).inputType !== "insertText") rabAkunAdd(i as HTMLInputElement); });
/** tambah cepat: [uraian, satuan, peran untuk hitung orang otomatis] */
const RAB_PRESET: Partial<Record<RabSec, [string, string, string?][]>> = {
  lembur: [["Uang lembur", "Jam"]],
  modal: [["Pengadaan peralatan & mesin (komputer / laptop)", "Unit"], ["Pengadaan meubelair", "Unit"], ["Pengadaan kendaraan", "Unit"]],
  kantor: [["ATK & keperluan kantor", "Paket"], ["Langganan daya & jasa (listrik, air, internet)", "Bulan"], ["Pemeliharaan gedung & kantor", "Paket"], ["Pemeliharaan kendaraan", "Unit"], ["Konsumsi rapat", "OK"], ["Perjalanan dinas", "OK"]],
  honor: [["Honor pengawas (PML)", "OK", "Pengawas"], ["Honor pendata (PCL)", "OK", "Pendata"], ["Honor pengolahan", "OK"], ["Honor instruktur", "OJ"]],
  bahan: [["Uang pulsa / internet petugas", "OB"], ["ATK & penggandaan", "Paket"], ["Konsumsi rapat", "OK"], ["Konsumsi pelatihan", "OK"], ["Uang harian peserta", "OH"], ["Transport peserta", "OK"], ["Perlengkapan peserta", "Paket"], ["Spanduk", "Lembar"], ["Sewa gedung", "Hari"]],
};
/** pilihan satuan baris biaya; selain ini → "Lainnya" (diketik bebas) */
const RAB_SAT = ["OK", "OB", "OP", "OH", "OJ", "Paket", "Kegiatan", "Dokumen", "Lembar", "Unit", "Hari", "Kali", "Bulan", "Set"];
const RAB_VIEWS: [string, string][] = [...RAB_SECS.map((s): [string, string] => [s.id, s.n]), ["rekap", "Rekap RAB"], ["timeline", "Timeline Kegiatan"]];
let rabCur: string | null = LS.get<string | null>("st.rabCur", null), rabView = LS.get<string>("st.rabView", "honor");

/* ---------- dua menu, satu editor: RAB PPIS (semua RO kecuali 2886) & Belanja Dukman (khusus RO 2886 Dukungan Manajemen) ---------- */
const RO_DUKMAN = "2886";
let rabMode: "ppis" | "dukman" = "ppis";
const rabIsDukman = (ro: string): boolean => String(ro || "").split(".")[0] === RO_DUKMAN;
/** RO boleh dipakai di menu yang sedang dibuka */
const rabRoOk = (ro: string): boolean => rabMode === "dukman" ? rabIsDukman(ro) : !rabIsDukman(ro);
const rabMenuOf = (d: RabDoc): "rab" | "dukman" => rabIsDukman(d.ro) ? "dukman" : "rab";
const rabModeNm = (): string => rabMode === "dukman" ? "Belanja Dukman" : "RAB PPIS";
/** buka RAB tertentu di menu yang sesuai RO-nya */
function rabShowDoc(d: RabDoc): void { rabCur = d._id; LS.set("st.rabCur", d._id); $("#rabHead").dataset.new = ""; show(rabMenuOf(d)); }
const rabDoc = (): RabDoc | null => rabDB.find(d => d._id === rabCur && rabRoOk(d.ro)) || null;
/** bulan pelaksanaan RAB: opsional (bln = -1 → belum ditentukan), satu bulan, beberapa bulan, sampai setahun */
const rabNoBln = (d: RabDoc): boolean => !(d.bln >= 0);
const rabBlnTo = (d: RabDoc): number => rabNoBln(d) ? -1 : Math.max(d.bln, d.blnTo ?? d.bln);
const rabMonths = (d: RabDoc): number[] => { const o: number[] = []; if (rabNoBln(d)) return o; for (let m = d.bln; m <= rabBlnTo(d); m++) o.push(m); return o; };
const rabBlnTxt = (d: RabDoc): string => rabNoBln(d) ? "—" : rabBlnTo(d) === d.bln ? BULAN[d.bln] || "" : rabBlnTo(d) - d.bln === 11 ? "Setahun (Januari – Desember)" : `${BULAN[d.bln]} – ${BULAN[rabBlnTo(d)]} (${rabBlnTo(d) - d.bln + 1} bulan)`;
/** nilai dibagi rata ke beberapa bulan (kelipatan 1.000; sisa ke bulan terakhir) */
const rabSplit = (v: number, n: number): number[] => { if (n <= 1) return [v]; const per = Math.floor(v / n / 1000) * 1000, a = Array(n).fill(per); a[n - 1] = v - per * (n - 1); return a; };
/** bagian yang dipakai RAB ini (data lama tanpa pilihan = semua) */
const rabSecsOf = (doc: RabDoc): RabSec[] => doc.secs?.length ? RAB_SECS.map(s => s.id).filter(id => doc.secs!.includes(id)) : rabSecsMode(rabAkMoOf(doc.ro)).map(s => s.id);
const rabSecHas = (doc: RabDoc, sec: RabSec): boolean => (RAB_DEF[sec].trip ? doc.trips : doc.items).some(x => x.sec === sec);
let rabSecSel = new Set<RabSec>(), rabSecOpen = false;
/** tampilkan juga bagian yang pagunya tidak ada di POK RO ini (bawaan: disembunyikan, tidak dihapus) */
let rabSecAll = false;
function rabSecPickUI(doc: RabDoc | null, neu: boolean): void {
  const ro = $<HTMLSelectElement>("#rabRo").value, show = neu ? !!ro : rabSecOpen && !!doc;
  $("#rabSecPick").hidden = !show; if (!show) return;
  const cur = neu ? rabSecSel : new Set(rabSecsOf(doc!)), roX = neu ? ro : doc!.ro, dets = (id: RabSec): Detil[] => pokDetil().filter(d => d.a.ro === roX && rabAkOk(id, d.a.akun, rabAkMoOf(roX)));
  /* bagian tanpa pagu di POK (tidak ada detil, atau pagunya 0 / diblokir) disembunyikan otomatis — kecuali sudah dipilih / sudah berisi; bisa ditampilkan lagi */
  const info = RAB_SECS.filter(s => rabSecsMode(rabAkMoOf(roX)).includes(s) || cur.has(s.id) || (!neu && !!doc && rabSecHas(doc, s.id))).map(s => { const ds = dets(s.id), pg = ds.reduce((t, d) => t + rabPagu(d), 0); return { s, n: ds.length, pg, keep: pg > 0 || cur.has(s.id) || (!neu && !!doc && rabSecHas(doc, s.id)) }; });
  const hid = info.filter(x => !x.keep);
  $("#rabSecList").innerHTML = info.filter(x => x.keep || rabSecAll).map(({ s, n, pg, keep }) => `<label class="${cur.has(s.id) ? "on" : ""}${keep && pg > 0 ? "" : " nopagu"}" title="Akun ${esc(rabAkTxt(s.id, rabAkMoOf(roX)))}"><input type="checkbox" data-rsec="${s.id}" ${cur.has(s.id) ? "checked" : ""}> ${esc(s.n)} <small>${pg > 0 ? `${n} detil · pagu ${rpShort(pg)}` : n ? `${n} detil · pagu 0` : "tidak ada pagu di POK RO ini"}</small></label>`).join("")
    + (hid.length ? `<button type="button" class="rsp-more" data-rsecall title="${esc(hid.map(x => x.s.n).join(", "))}">${rabSecAll ? "Sembunyikan lagi bagian tanpa pagu" : `+ Tampilkan ${hid.length} bagian tanpa pagu`}</button>` : "")
    + (!info.some(x => x.keep) && !rabSecAll ? `<span class="muted" style="font-size:12.5px;align-self:center">RO ini tidak punya pagu untuk bagian RAB mana pun.</span>` : "");
}
const rabRos = (): [string, string][] => [...new Map(angPok().akun.filter(a => rabRoOk(a.ro)).map((a): [string, string] => [a.ro, a.roNama])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
const rabRoNama = (ro: string): string => String(angPok().akun.find(a => a.ro === ro)?.roNama || "").trim();
const rabPagu = (d: Detil): number => d.blokir ? 0 : d.j;
/** detil POK yang boleh dipakai bagian ini: di RO RAB dan akunnya sesuai */
const rabDetils = (doc: RabDoc, sec: RabSec): Detil[] => pokDetil().filter(d => d.a.ro === doc.ro && rabAkOk(sec, d.a.akun, rabAkMoOf(doc.ro)));
const rabLineTot = (l: RabLine): number => Math.max(0, num(l.org || 1)) * num(l.vol) * num(l.harga);
const isoDate = (iso: string): Date | null => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const isoStr = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const rabTripEnd = (t: RabTrip): Date | null => { const a = isoDate(t.pergi); return a ? new Date(a.getFullYear(), a.getMonth(), a.getDate() + Math.max(1, num(t.hari) || 1) - 1) : null; };
const rabPegNama = (t: RabTrip): string => (t.c && pegMap()[t.c]?.nama) || t.nama || "";
/** kunci tautan pengawas ↔ petugas: kode pegawai, atau "~RencanaPengawas2" untuk rencana bernomor (unik per RAB) */
const rabLink = (t: RabTrip): string => t.c || (t.rencana && t.nama ? "~" + t.nama : "");
/** beri nomor unik pada rencana: RencanaPengawas1, RencanaPengawas2, RencanaPetugas1, … (nomor yang sudah unik dipertahankan) */
function rabRencanaNama(doc: RabDoc, t: RabTrip, rc: "Pengawas" | "Petugas", want = ""): string {
  const used = new Set(doc.trips.filter(x => x !== t && x.rencana).map(x => acNorm(x.nama).replace(/\s+/g, "")));
  const w = acNorm(want).replace(/\s+/g, ""); if (/\d+$/.test(w) && !used.has(w)) return "Rencana" + rc + w.match(/\d+$/)![0];
  let n = 1; while (used.has(("rencana" + rc + n).toLowerCase())) n++; return "Rencana" + rc + n;
}
/** RAB lama: rencana tanpa nomor / bernomor kembar → dinomori ulang; tautan petugas ikut */
function rabUniqRencana(doc: RabDoc): void {
  const seen = new Set<string>();
  for (const t of doc.trips){ if (!t.rencana || t.c) continue; const k = acNorm(t.nama).replace(/\s+/g, "");
    if (/\d+$/.test(k) && !seen.has(k)){ seen.add(k); continue; }
    const old = rabLink(t); t.nama = ""; t.nama = rabRencanaNama(doc, t, t.rencana); seen.add(acNorm(t.nama));
    if (old && !/\d+$/.test(k)) for (const x of doc.trips) if (x !== t && x.pml === old && t.peran === "Pengawas") x.pml = rabLink(t); }   // nomor kembar: tautan tetap milik yang pertama
}
const rabKamTxt = (t: RabTrip): string => { const M = kamByKey(); return [...t.kam.map(k => M[k] ? title(M[k].kampung) : k.split("|").pop() || k), ...t.kamBad].join(", "); };

const rabKamNm = (k: string): string => { const M = kamByKey(); return M[k] ? title(M[k].kampung) : k.split("|").pop() || k; };
/* ---------- jadwal per kampung per hari; pengawas mengikuti petugas yang dibawahinya ---------- */
/** kampung yang dikunjungi tiap hari tugas: jadwal pengawas tersimpan, atau kampung dibagi rata menurut urutan rute */
const RAB_PSEP = "\n";
function rabDays(t: RabTrip): string[][] {
  const H = Math.max(1, num(t.hari) || 1), n = t.kam.length;
  /* plan: satu entri per hari; beberapa kampung pada hari yang sama (pengawas Perjadin Lokal) dipisah RAB_PSEP — kunci kampung sendiri boleh berisi "|" */
  if (t.plan && t.plan.length === H && t.plan.every(e => e.split(RAB_PSEP).every(k => t.kam.includes(k)))) return t.plan.map(e => e.split(RAB_PSEP));
  return Array.from({ length: H }, (_, i) => !n ? [] : n >= H ? t.kam.slice(Math.floor(i * n / H), Math.floor((i + 1) * n / H)) : [t.kam[Math.floor(i * n / H)]]);
}
/** tanggal (ISO) → kampung hari itu */
function rabDayMap(t: RabTrip): Map<string, string[]> {
  const a = isoDate(t.pergi), m = new Map<string, string[]>(); if (!a) return m;
  rabDays(t).forEach((ks, i) => m.set(isoStr(new Date(a.getFullYear(), a.getMonth(), a.getDate() + i)), ks));
  return m;
}
const rabOverlap = (a: RabTrip, b: RabTrip): number => { const A = rabDayMap(a); let n = 0; for (const d of rabDayMap(b).keys()) if (A.has(d)) n++; return n; };
/** petugas (Pendata, bagian yang sama) yang dibawahi perjalanan pengawas ini; bila pengawas punya >1 perjalanan, petugas ikut yang tanggalnya paling beririsan */
function rabSubs(doc: RabDoc, p: RabTrip): RabTrip[] {
  const lk = rabLink(p); if (p.peran !== "Pengawas" || !lk) return [];
  const sibs = doc.trips.filter(t => t.sec === p.sec && t.peran === "Pengawas" && rabLink(t) === lk);
  return doc.trips.filter(t => t.sec === p.sec && t.peran === "Pendata" && t.pml === lk && t !== p).filter(t => { if (sibs.length < 2) return true; let best = sibs[0], bo = 0; for (const s0 of sibs){ const o = rabOverlap(s0, t); if (o > bo){ bo = o; best = s0; } } return best === p; });
}
/** semua kampung petugas bawahan pengawas (urut rute petugas) */
const rabSubKam = (doc: RabDoc, p: RabTrip): string[] => [...new Set(rabSubs(doc, p).flatMap(t => t.kam))];
/** kampung yang diawasi: pilihan pengawas (minimal 1, hanya dari kampung petugasnya), bawaan semua */
function rabPickOf(doc: RabDoc, p: RabTrip): string[] { const all = rabSubKam(doc, p), pk = (p.pick || []).filter(k => all.includes(k)); return pk.length ? pk : all; }
/** jadwal pengawas: lama hari = lama tugas petugas terlama; jendela tanggal dipilih yang paling banyak beririsan dengan petugas
    di kampung terpilih; tiap hari pengawas berada di kampung terpilih salah satu petugas, mendahulukan petugas yang belum didampingi */
function rabPlanFor(doc: RabDoc, p: RabTrip): { pergi: string; hari: number; kam: string[]; plan: string[] } | null {
  const subT = rabSubs(doc, p).filter(t => t.pergi && t.kam.length); if (!subT.length) return null;
  const pick = new Set(rabPickOf(doc, p)), subs = subT.map(t => { const m = rabDayMap(t); for (const [d, ks] of m){ const f = ks.filter(k => pick.has(k)); if (f.length) m.set(d, f); else m.delete(d); } return m; });
  const H = Math.max(...subT.map(t => Math.max(1, num(t.hari) || 1)));
  const dates = [...new Set(subs.flatMap(m => [...m.keys()]))].sort(); if (!dates.length) return null;
  const day = (a: Date, i: number): string => isoStr(new Date(a.getFullYear(), a.getMonth(), a.getDate() + i));
  /* pilih tanggal mulai (salah satu tanggal petugas) dengan cakupan terbanyak: hari berpetugas, lalu jumlah petugas tersentuh */
  let a = isoDate(dates[0])!, bestSc = -1;
  for (const s of dates){ const A = isoDate(s)!, hit = new Set<number>(); let dd = 0;
    for (let i = 0; i < H; i++){ const d = day(A, i); let any = false; subs.forEach((m, si) => { if (m.has(d)){ any = true; hit.add(si); } }); if (any) dd++; }
    const sc = hit.size * 1000 + dd; if (sc > bestSc){ bestSc = sc; a = A; } }
  const plan: string[] = [], seen = new Set<number>(), multi = rabJenisOf(p) === "Lokal" || RAB_DEF[p.sec]?.fix === "Lokal"; let prev = "";
  for (let i = 0; i < H; i++){
    const d = day(a, i), cand = new Map<string, number[]>();
    subs.forEach((m, si) => (m.get(d) || []).forEach(k => { const l = cand.get(k) || []; l.push(si); cand.set(k, l); }));
    let best = prev, bs = -1;
    for (const [k, l] of cand){ const sc = l.filter(x => !seen.has(x)).length * 100 + l.length * 10 + (k === prev ? 1 : 0); if (sc > bs){ bs = sc; best = k; } }
    if (!best){ /* hari tanpa petugas di kampung terpilih (awal jendela): pakai kampung terpilih terdekat berikutnya */
      for (let j = i + 1; j < H && !best; j++){ const d2 = day(a, j); for (const m of subs){ const ks = m.get(d2); if (ks?.length){ best = ks[0]; break; } } } best ||= [...pick][0] || ""; }
    /* Perjadin Lokal: pengawas boleh mendatangi 2 kampung lokal atau lebih pada tanggal yang sama → semua kampung petugas hari itu */
    if (multi && cand.size > 1){ const ks = [best, ...[...cand.keys()].filter(k => k !== best)]; ks.forEach(k => cand.get(k)!.forEach(x => seen.add(x))); plan.push(ks.join(RAB_PSEP)); prev = ks[ks.length - 1]; continue; }
    (cand.get(best) || []).forEach(x => seen.add(x)); plan.push(best); prev = best;
  }
  return { pergi: isoStr(a), hari: H, kam: [...new Set(plan.flatMap(e => e.split(RAB_PSEP)))].filter(Boolean), plan };
}
/** periksa aturan "pada tanggal yang sama pengawas & petugasnya di kampung yang sama": tanggal yang melanggar + petugas yang belum didampingi */
function rabPlanCheck(doc: RabDoc, p: RabTrip): { bad: string[]; miss: RabTrip[]; auto: boolean } | null {
  const pick = new Set(rabPickOf(doc, p)), subs = rabSubs(doc, p).filter(t => t.pergi && t.kam.some(k => pick.has(k))); if (!subs.length) return null;
  const P = rabDayMap(p), S = subs.map(t => { const m = rabDayMap(t); for (const [d, ks] of m) if (!ks.some(k => pick.has(k))) m.delete(d); return m; }), bad: string[] = [], hit = new Set<number>();
  for (const [d, ks] of P){ const on = S.map((m, i) => ({ i, ks: m.get(d) })).filter(x => x.ks); if (!on.length) continue;
    const ok = on.filter(x => x.ks!.some(k => ks.includes(k))); ok.forEach(x => hit.add(x.i)); if (!ok.length) bad.push(d); }
  const au = rabPlanFor(doc, p), auto = !!au && au.pergi === p.pergi && au.hari === Math.max(1, num(p.hari) || 1) && JSON.stringify(rabDays(p)) === JSON.stringify(au.plan.map(e => e.split(RAB_PSEP)));
  return { bad, miss: subs.filter((_, i) => !hit.has(i)), auto };
}
function rabPlanWarn(doc: RabDoc, p: RabTrip): string {
  /* 1 pengawas membawahi minimal 1 petugas */
  const few = p.peran === "Pengawas" && rabLink(p) && !rabSubs(doc, p).length && doc.trips.some(t => t.sec === p.sec && t.peran === "Pendata") ? "pengawas belum membawahi petugas — pilih pengawas ini di kolom Pengawas petugasnya" : "";
  const c = rabPlanCheck(doc, p); if (!c || (!c.bad.length && !c.miss.length)) return few;
  const nm = c.miss.map(t => rabPegNama(t).split(",")[0]).join(", ");
  if (c.auto) return [few, c.miss.length ? `tidak sempat mendampingi ${nm} — petugas bertugas bersamaan di kampung berbeda; geser tanggal petugas, kurangi kampung yang diawasi, atau tambah pengawas` : ""].filter(Boolean).join(" · ");
  return [few, !p.pergi ? "jadwal pengawas belum bertanggal" : "", c.bad.length ? `tidak sekampung dengan petugas pada ${c.bad.map(d => { const x = isoDate(d)!; return `${x.getDate()} ${BLN_S[x.getMonth()]}`; }).join(", ")}` : "", c.miss.length ? `belum mendampingi ${nm}` : ""].filter(Boolean).join("; ") + " — klik “Sesuaikan jadwal pengawas”";
}
/** terapkan jadwal otomatis ke semua pengawas (satu bagian, atau seluruh RAB); hasil: jumlah perjalanan pengawas yang berubah */
function rabPlanApply(doc: RabDoc, sec?: RabSec): number {
  let n = 0;
  for (const p of doc.trips.filter(t => t.peran === "Pengawas" && (!sec || t.sec === sec))){
    const au = rabPlanFor(doc, p); if (!au) continue;
    const same = p.pergi === au.pergi && num(p.hari) === au.hari && JSON.stringify(p.kam) === JSON.stringify(au.kam) && JSON.stringify(p.plan || []) === JSON.stringify(au.plan);
    if (same) continue;
    if (JSON.stringify(p.kam) !== JSON.stringify(au.kam) || num(p.hari) !== au.hari) delete p.rute;
    p.pergi = au.pergi; p.hari = au.hari; p.kam = au.kam; p.kamBad = []; p.plan = au.plan; n++;
  }
  return n;
}

/* ---------- pasangan persis pengawas–pendata: kampung tujuan sama persis & tanggal sama persis ----------
   → (1) satu Surat Tugas Terlampir saat dibuat dari RAB; (2) lintasan transport > Rp 2.000.000 hanya dibayarkan ke pengawas, pendata Rp 0.
   Pendata boleh berdiri sendiri (tanpa pengawas); aturan ini hanya berlaku bila ada pengawas yang sama persis. */
const rabKamKey = (t: RabTrip): string => [...t.kam].sort().join("|");
/** sama persis: bagian sama, himpunan kampung sama (tidak kosong), tanggal berangkat & lama hari sama */
const rabSame = (a: RabTrip, b: RabTrip): boolean => a.sec === b.sec && !!a.pergi && a.pergi === b.pergi && Math.max(1, num(a.hari) || 1) === Math.max(1, num(b.hari) || 1) && a.kam.length > 0 && rabKamKey(a) === rabKamKey(b);
/** pengawas pasangan persis pendata ini; pengawas yang memang dipilih di kolom Pengawas didahulukan */
function rabPairPml(doc: RabDoc, t: RabTrip): RabTrip | null {
  if (t.peran !== "Pendata") return null;
  const c = doc.trips.filter(p => p !== t && p.peran === "Pengawas" && rabSame(p, t));
  return c.find(p => !!rabLink(p) && rabLink(p) === t.pml) || c[0] || null;
}
/* ---------- Bulan Mulai & Bulan Selesai KOLEKTIF per bagian (Honor, Pelatihan & Bahan, tiap Perjadin) ----------
   Satu pilihan untuk semua baris di bagian itu, di dasar bagiannya. Otomatis: bulan tanggal berangkat s.d. bulan tanggal kembali perjalanan
   bagian itu (bagian tanpa perjalanan → rentang semua perjalanan RAB). Diubah sendiri → man (tidak ditimpa lagi).
   doc.bln / doc.blnTo = rentang gabungan semua bagian (dihitung, dipakai Daftar RAB & filter bulan). */
function rabTripMonths(ts: RabTrip[]): [number, number] {
  const y = +angYear, m = (d: Date, lewat: number): number => d.getFullYear() === y ? d.getMonth() : d.getFullYear() < y ? 0 : lewat;
  let lo = 99, hi = -1;
  for (const t of ts){ const a = isoDate(t.pergi), b = rabTripEnd(t); if (!a || !b) continue; lo = Math.min(lo, m(a, 11)); hi = Math.max(hi, m(b, 11)); }
  return hi < 0 ? [-1, -1] : [lo, Math.max(lo, hi)];
}
function rabSecBln(doc: RabDoc, sec: RabSec): [number, number] {
  const x = doc.blnSec?.[sec];
  if (doc.jk === "rutin" && x?.man && x.mons?.length) return [Math.min(...x.mons), Math.max(...x.mons)];
  const one = doc.jk !== "rutin";   // SEMESTER/TAHUNAN: satu bulan pelaksanaan saja (untuk sinkronisasi RPD)
  if (x?.man && num(x.bln) >= 0){ const a = num(x.bln); return one ? [a, a] : [a, Math.max(a, num(x.blnTo ?? a))]; }
  const own0 = rabTripMonths(doc.trips.filter(t => t.sec === sec)), own = own0[0] >= 0 ? own0 : rabTripMonths(doc.trips);
  return one && own[0] >= 0 ? [own[0], own[0]] : own;
}
/** bulan-bulan (0–11) satu bagian */
const rabSecMonths = (doc: RabDoc, sec: RabSec): number[] => {
  const x = doc.blnSec?.[sec]; if (doc.jk === "rutin" && x?.man && x.mons?.length) return [...x.mons].sort((a, b) => a - b);   // BLN/TW/SUB: bulan terpilih (boleh terpisah)
  const [a, b] = rabSecBln(doc, sec), o: number[] = []; if (a >= 0) for (let m = a; m <= b; m++) o.push(m); return o; };
/** simpan bulan tiap bagian ke datanya + rentang gabungan ke doc.bln / doc.blnTo (otomatis ikut tanggal bila belum diatur sendiri) */
function rabSyncMonths(): void {
  for (const d of rabDB){
    /* RAB lama: bulan yang diatur di kepala RAB (doc.bln/blnTo) menjadi bulan semua bagiannya */
    if (!d.blnSec && num(d.bln) >= 0){ d.blnSec = {}; for (const id of rabSecsOf(d)) d.blnSec[id] = { bln: d.bln, blnTo: rabBlnTo(d), man: true }; }
    const sec: NonNullable<RabDoc["blnSec"]> = {}; let lo = 99, hi = -1;
    for (const id of rabSecsOf(d)){ const [a, b] = rabSecBln(d, id); sec[id] = { bln: a, blnTo: b, ...(d.blnSec?.[id]?.man ? { man: true } : {}), ...(d.blnSec?.[id]?.mons?.length ? { mons: d.blnSec[id]!.mons } : {}) }; if (a >= 0){ lo = Math.min(lo, a); hi = Math.max(hi, b); } }
    d.blnSec = sec; d.bln = hi < 0 ? -1 : lo; d.blnTo = hi < 0 ? -1 : hi;
    for (const x of [...d.items, ...d.trips] as unknown as Record<string, unknown>[]){ delete x.bln; delete x.blnTo; delete x.blnMan; }   // sisa bulan per item (versi lama) dibuang
  }
}
/** ubah satu kolom bulan bagian: selesai tidak boleh lebih awal dari mulai */
function rabSetSecBln(doc: RabDoc, sec: RabSec, f: "bln" | "blnTo", v: number): void {
  let [a, b] = rabSecBln(doc, sec);
  if (doc.jk !== "rutin"){ a = b = v; (doc.blnSec ||= {})[sec] = { bln: a, blnTo: b, man: true }; return; }   // SEMESTER/TAHUNAN: satu bulan
  if (f === "bln"){ a = v; if (v < 0) b = -1; else if (!(b >= v)) b = v; } else { b = v; if (v >= 0 && !(a >= 0)) a = v; if (v >= 0 && a > v) a = v; }
  (doc.blnSec ||= {})[sec] = { bln: a, blnTo: b, man: true };
}
/* pop up bulan: catat yang terbuka; klik di luar menutupnya */
document.addEventListener("toggle", e => { const d = tg(e).closest?.<HTMLDetailsElement>("details.rab-blnpop"); if (d) rabBlnOpen = d.open ? d.dataset.bp || "" : (rabBlnOpen === d.dataset.bp ? "" : rabBlnOpen); }, true);
document.addEventListener("click", e => { for (const d of document.querySelectorAll<HTMLDetailsElement>("details.rab-blnpop[open]")) if (!d.contains(tg(e))){ d.open = false; rabBlnOpen = ""; } });
/** BLN/TW/SUB: centang / lepas satu bulan pelaksanaan bagian (boleh beberapa bulan terpisah) */
function rabToggleMon(doc: RabDoc, sec: RabSec, m: number, on: boolean): void {
  const cur = new Set(rabSecMonths(doc, sec)); on ? cur.add(m) : cur.delete(m);
  const mons = [...cur].sort((a, b) => a - b); (doc.blnSec ||= {})[sec] = mons.length ? { bln: mons[0], blnTo: mons[mons.length - 1], man: true, mons } : { bln: -1, blnTo: -1, man: true };
}
let rabBlnOpen = "";   // bagian yang pop up bulannya sedang terbuka (tetap terbuka setelah digambar ulang)
/** teks ringkas bulan bagian: "Maret – Juni" / "Feb, Mei, Agu, Nov" */
function rabMonTxt(doc: RabDoc, sec: RabSec): string {
  const ms = rabSecMonths(doc, sec); if (!ms.length) return "— belum ditentukan —";
  const run = ms.every((m, i) => !i || m === ms[i - 1] + 1);
  return run ? (ms.length === 1 ? BULAN[ms[0]] : `${BULAN[ms[0]]} – ${BULAN[ms[ms.length - 1]]}`) : ms.map(m => BLN_S[m]).join(", ");
}
/** pilihan bulan kolektif di dasar bagian: satu kolom, pilihannya di pop up (TAHUNAN: Bulan Mulai–Selesai; BLN/TW/SUB: centang beberapa bulan) */
function rabSecBlnHtml(doc: RabDoc, sec: RabSec): string {
  const [b0, b1] = rabSecBln(doc, sec), man = !!doc.blnSec?.[sec]?.man, rut = doc.jk === "rutin", ms = new Set(rabSecMonths(doc, sec));
  const opt = (sel: number, min: number): string => `<option value="-1" ${sel < 0 ? "selected" : ""}>— belum ditentukan —</option>` + BULAN.map((b, i) => `<option value="${i}" ${i === sel ? "selected" : ""} ${i < min ? "disabled" : ""}>${b}</option>`).join("");
  const asal = RAB_DEF[sec].trip ? "tanggal berangkat & lama hari perjalanan" : "rentang perjalanan RAB";
  const tot = rabSecTot(doc, sec), per = ms.size ? rabSplit(tot, ms.size) : [];
  const pop = rut
    ? `<div class="rbp-mons">${BULAN.map((b, i) => `<label class="${ms.has(i) ? "on" : ""}"><input type="checkbox" data-sbm="${i}" ${ms.has(i) ? "checked" : ""}> ${b}</label>`).join("")}</div>
       <div class="lsub">BLN/TW/SUB: centang semua bulan pelaksanaan (boleh terpisah, mis. Feb, Mei, Agu, Nov). Total dibagi rata ke bulan terpilih untuk RPD.</div>`
    : `<label>Bulan RPD <select data-sb="bln">${opt(b0, 0)}</select></label><div class="lsub">SEMESTER/TAHUNAN: pilih satu bulan — seluruh total bagian ini masuk ke RPD bulan tersebut.</div>`;
  return `<div class="rab-secbln"><b>Bulan pelaksanaan ${esc(RAB_DEF[sec].n)}</b> <span class="muted">· berlaku untuk semua baris di bagian ini</span>
    <details class="rab-blnpop" data-bp="${sec}" ${rabBlnOpen === sec ? "open" : ""}><summary title="Klik untuk memilih bulan">${esc(rabMonTxt(doc, sec))} <span class="muted">▾</span></summary><div class="rbp-in">${pop}</div></details>
    ${man ? `<button type="button" class="lnk" data-sbauto title="Kembali mengikuti ${asal}">↺ otomatis</button>` : `<span class="tag" title="Mengikuti ${asal} — ubah untuk mengatur sendiri">otomatis</span>`}
    ${rut && ms.size && tot ? `<span class="muted" title="Total Anggaran bagian ini dibagi rata ke ${ms.size} bulan terpilih">RPD: Rp ${rupiah(per[0])} / bulan × ${ms.size} bulan</span>` : ""}</div>`;
}
/** BLN/TW/SUB, bagian Perjadin: Banyak Rutinan Setahun × Total RAB Perjadin = Total Anggaran (di bawah tabel, sebelum cek pagu) */
function rabRutinHtml(doc: RabDoc, sec: RabSec): string {
  if (doc.jk !== "rutin" || !RAB_DEF[sec].trip) return "";
  const base = rabSecBase(doc, sec), n = rabMul(doc, sec);
  return `<div class="rab-rutin"><label>Banyak Rutinan Setahun <input type="number" min="1" step="1" data-rutin="${sec}" value="${esc(doc.rutin?.[sec] ?? "")}" placeholder="1"></label>
    <span>× Total RAB ${esc(RAB_DEF[sec].n)} <b>Rp ${rupiah(base)}</b> = Total Anggaran <b class="rab-rutin-tot">Rp ${rupiah(base * n)}</b></span></div>`;
}
/** "RencanaPengawas" / "RencanaPetugas" (atau "Rencana Petugas") → jenis rencana; selain itu null */
function rabRencanaOf(v: string): "Pengawas" | "Petugas" | null { const n = acNorm(v).replace(/\s+/g, "").replace(/\d+$/, ""); return n === "rencanapengawas" ? "Pengawas" : n === "rencanapetugas" ? "Petugas" : null; }
const rabIsRencana = (t: RabTrip): boolean => !!t.rencana && !t.c;
/** BENTROK (error) antar perjalanan RAB + terhadap surat tugas yang sudah ada:
    (1) orang yang sama, tanggal beririsan; (2) dua orang berbeda di kampung yang sama pada hari yang sama — KECUALI pengawas dengan petugas yang dibawahinya
    (RencanaPengawas boleh dengan petugas mana pun di bagian itu, karena belum bisa ditautkan); petugas di bawah pengawas yang sama juga boleh satu sama lain; (3) petugas sudah punya surat tugas lain di rentang itu
    (surat yang dibuat dari RAB ini sendiri tidak dihitung). Perjalanan tanpa tanggal / kampung tidak diperiksa. */
function rabClashAll(doc: RabDoc): Map<RabTrip, string[]> {
  const out = new Map<RabTrip, string[]>(), add = (t: RabTrip, m: string): void => { const a = out.get(t) || out.set(t, []).get(t)!; if (!a.includes(m)) a.push(m); };
  /* Perjadin Luar Kota: tanpa pengawas, semua petugas pegawai (bukan mitra) */
  for (const t of doc.trips){ if (t.sec !== "luar") continue;
    if (t.peran === "Pengawas" || t.rencana === "Pengawas") add(t, "Perjadin Luar Kota tidak punya pengawas — semua petugas pegawai");
    if (t.c && isMitra(pegMap()[t.c])) add(t, `${(rabPegNama(t).split(",")[0]) || "petugas"} adalah mitra — Perjadin Luar Kota hanya untuk pegawai`); }
  const T = doc.trips.filter(t => isoDate(t.pergi)), dm = new Map(T.map(t => [t, rabDayMap(t)] as [RabTrip, Map<string, string[]>])), nm = (t: RabTrip): string => rabPegNama(t).split(",")[0] || "petugas", fd = (iso: string): string => fmtDate(isoDate(iso)!);
  /* petugas (pendata) di bawah pengawas yang sama boleh sekampung & setanggal — semuanya menjadi satu ST Terlampir */
  const sibOk = (p: RabTrip, q: RabTrip): boolean => p.peran === "Pendata" && q.peran === "Pendata" && p.sec === q.sec && !!p.pml && p.pml === q.pml;
  const supOk = (p: RabTrip, q: RabTrip): boolean => p.peran === "Pengawas" && q.peran === "Pendata" && p.sec === q.sec && (!rabLink(p) ? true : q.pml === rabLink(p));
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++){
    const a = T[i], b = T[j], A = dm.get(a)!, B = dm.get(b)!;
    if (a.c && a.c === b.c){ const d = [...A.keys()].find(k => B.has(k)); if (d){ add(a, `bentrok tanggal dengan ${RAB_DEF[b.sec].n} (${fd(d)}) — ${nm(a)} tidak bisa di dua tempat sekaligus`); add(b, `bentrok tanggal dengan ${RAB_DEF[a.sec].n} (${fd(d)}) — ${nm(b)} tidak bisa di dua tempat sekaligus`); } continue; }
    if (supOk(a, b) || supOk(b, a) || sibOk(a, b)) continue;
    for (const [d, ks] of A){ const kb = B.get(d), k = kb && ks.find(x => kb.includes(x)); if (k){ const kn = rabKamNm(k); add(a, `bentrok kampung & tanggal dengan ${nm(b)} (${kn}, ${fd(d)})`); add(b, `bentrok kampung & tanggal dengan ${nm(a)} (${kn}, ${fd(d)})`); break; } }
  }
  const pool = records.filter(x => x._rabId !== doc._id);
  for (const t of T){ if (!t.c) continue; const cf = findConflicts(rabTripRec(doc, t), pool, null); if (cf.length) add(t, `${nm(t)} sudah memiliki surat tugas pada ${cf[0].tgl} (ST ${cf[0].nomor})`); }
  return out;
}
/** petugas berperan Kepala (flag di Pegawai): boleh mengisi nominal penginapan sendiri */
const rabKepala = (t: RabTrip): boolean => !!t.c && hasRole(pegMap()[t.c], ["KEPALA"]);
/** inap per malam (tanpa hotel): nominal sendiri milik Kepala bila diisi, selain itu tarif inap RAB */
const rabInapOf = (doc: RabDoc, t: RabTrip): number => rabKepala(t) && num(t.inapNom) > 0 ? num(t.inapNom) : (doc.inap ?? defInap());
/** perjalanan → rekaman Surat Tugas semu, supaya biaya memakai aturan yang sama (SK transport, uang harian, inap, hotel) */
function rabTripRec(doc: RabDoc, t: RabTrip, auto = false): StRecord {
  const a = isoDate(t.pergi), b = rabTripEnd(t), H = Math.max(1, num(t.hari) || 1), lok = t.jenis === "Lokal", noI = lok || t.jenis === JEN_TU;
  const hotel = noI || t.sec !== "luar" ? 0 : Math.min(Math.max(0, num(t.hotel)), Math.max(0, H - 1));   // hotel hanya Perjadin Luar Kota
  const r: StRecord = { JENIS: t.jenis, KD_NAMA_SPD: t.c, TEMPAT_BERANGKAT: "Kampung Semu", LAMA_JALAN: H, _kampung: t.kam.map(k => ({ k, pp: true })),
    TGL_PERGI: a ? fmtDate(a) : "", TGL_PULANG: b ? fmtDate(b) : "", NILAI_UH: doc.uh ?? defUH(), TDK_INAP_HOTEL: rabInapOf(doc, t),
    LAMA_UH: lok ? 0 : H, LAMA_INAP: noI ? 0 : Math.max(0, H - 1 - hotel), LAMA_HOTEL: hotel, TARIF_HOTEL: hotel ? num(t.hotelTarif) : 0, MAK: detMap()[t.key]?.a.mak || "" };
  applyKampungToRec(r);
  /* Perjadin Lokal: pengawas yang mendatangi beberapa kampung pada tanggal yang sama → SEMUA kampung yang diawasi hari itu dibayar
     (tiap kampung 1 hari × tarif SK). Hari dihitung per tanggal jadwal, bukan dibagi rata ke semua kampung. */
  if (lok){ const days = rabDays(t); if (days.some(ks => ks.length > 1)){
    const M = kamByKey(), hit = new Map<string, number>(); for (const ks of days) for (const k of ks) if (M[k]) hit.set(k, (hit.get(k) || 0) + 1);
    const rows: RiilRow[] = [], tr: [string, number][] = [];
    for (const [k, h] of hit){ const km = M[k], unit = kamValue(km, true), row: RiilRow = [`Biaya Transport Lokal dari ${r.TEMPAT_BERANGKAT} ke Kampung ${title(km.kampung)} (${h} hari x ${rupiah(unit)})`, unit * h]; (kamLokal(km) ? rows : tr).push(row as [string, number]); }
    for (let i = 1; i <= MAXTR; i++) if (AUTO_RE.test(String(r["KetTransport_" + i] || ""))){ delete r["KetTransport_" + i]; delete r["Nilai" + i]; }
    if (rows.length) r._riilLok = rows; else delete r._riilLok;
    tr.slice(0, MAXTR).forEach(([k, v], i) => { r["KetTransport_" + (i + 1)] = k; r["Nilai" + (i + 1)] = v; }); } }
  if (t.rute && !auto){   // lintasan disunting sendiri → menggantikan baris transport otomatis
    for (let i = 1; i <= MAXTR; i++){ delete r["KetTransport_" + i]; delete r["Nilai" + i]; } delete r._riilLok;
    t.rute.filter(([k, v]) => String(k).trim() !== "" || num(v)).slice(0, MAXTR - 1).forEach(([k, v], i) => { r["KetTransport_" + (i + 1)] = String(k).trim() || "Transport"; r["Nilai" + (i + 1)] = num(v); });
  }
  /* Terlampir = pengawas + pendata sekampung & setanggal persis: bila perjalanan memakai mobil (tarif SK > batas, di atas Rp 2.000.000), SEMUA baris mobil —
     Transport Mobil, Lintasan Mobil, Inap Mobil — hanya untuk pengawas (Rp 0 untuk pendata); pendata hanya mendapat uang harian dan inap biasa */
  if (rabPairPml(doc, t)) for (let i = 1; i <= MAXTR; i++){ const k = String(r["KetTransport_" + i] || ""); if (/mobil/i.test(k) && num(r["Nilai" + i])){ r["Nilai" + i] = 0; r["KetTransport_" + i] = k + " (ditanggung pengawas)"; } }
  if (auto) return r;
  if (num(t.tr) && t.sec === "luar") for (let i = 1; i <= MAXTR; i++) if (!r["KetTransport_" + i] && !r["Nilai" + i]){ r["KetTransport_" + i] = t.sec === "luar" ? "Tiket / transport luar kota (PP)" : "Transport lain"; r["Nilai" + i] = num(t.tr); break; }
  return r;
}
/** lintasan & transport otomatis (aturan SK Transport) untuk rute kampung perjalanan ini, berurutan */
function rabAutoLegs(doc: RabDoc, t: RabTrip): [string, number][] {
  const r = rabTripRec(doc, t, true), out: [string, number][] = riilFilled(riilRows(r._riilLok)).map(([k, v]): [string, number] => [k, num(v)]);
  for (let i = 1; i <= MAXTR; i++) if (r["KetTransport_" + i] || r["Nilai" + i]) out.push([String(r["KetTransport_" + i] || ""), num(r["Nilai" + i])]);
  return out;
}
/** urutan kampung tujuan yang tersirat dari urutan baris lintasan ("… dari A ke Kampung X": tujuan tiap baris Transport / Lintasan menurut urutan baris; pulang ke asal diabaikan);
    null bila hasilnya bukan susunan ulang dari kampung yang sama */
function rabKamFromLegs(t: RabTrip, legs: [string, number][]): string[] | null {
  const by = new Map(t.kam.map(k => ["Kampung " + rabKamNm(k), k] as [string, string])), seq: string[] = [];
  for (const [ket] of legs){ const m = String(ket).match(/^Biaya (?:Transport|Lintasan)(?: Mobil)? dari .+? ke (Kampung .+?)(?: \(|$)/); const k = m && by.get(m[1].trim()); if (k && !seq.includes(k)) seq.push(k); }
  return seq.length === t.kam.length ? seq : null;
}
/** lintasan: yang disunting sendiri (t.rute), atau otomatis dari SK dengan urutan tampil pilihan pengguna (t.legOrd) — isi & harga tidak pernah berubah karena urutan */
const rabLegs = (doc: RabDoc, t: RabTrip): [string, number][] => {
  if (t.rute) return t.rute;
  const a = rabAutoLegs(doc, t), o = t.legOrd; if (!o?.length) return a;
  return a.map((x, i) => ({ x, i, k: o.indexOf(x[0]) })).sort((p, q) => (p.k < 0 ? 1e6 + p.i : p.k) - (q.k < 0 ? 1e6 + q.i : q.k)).map(z => z.x);
};
/** perjalanan yang panel lintasannya sedang dibuka */
const rabRuteOpen = new Set<string>();
function rabRuteHtml(doc: RabDoc, t: RabTrip): string {
  const M = kamByKey(), legs = rabLegs(doc, t), sum = legs.reduce((s, x) => s + num(x[1]), 0), open = rabRuteOpen.has(t.id), n = t.kam.length;
  const stops = t.kam.map((k, i) => `<span class="rt-k"><small>${i + 1}</small>${esc(M[k] ? title(M[k].kampung) : k.split("|").pop() || k)}${n > 1 ? `<button type="button" data-kmv="-1" data-ki="${i}" title="Majukan urutan" ${i ? "" : "disabled"}>‹</button><button type="button" data-kmv="1" data-ki="${i}" title="Mundurkan urutan" ${i < n - 1 ? "" : "disabled"}>›</button>` : ""}</span>`);
  const path = n ? [`<b>Semu</b>`, ...stops, `<b>Semu</b>`].join(`<i>→</i>`) : `<span class="muted">isi kampung tujuan untuk melihat rute</span>`;
  return `<div class="rt-rute"><div class="rt-path"><span class="muted">Rute</span>${path}${t.kamBad.length ? `<span class="bad">+ di luar SK: ${esc(t.kamBad.join(", "))}</span>` : ""}
      <button type="button" class="lnk" data-rtog>${open ? "▾" : "▸"} Lintasan &amp; biaya transport (${legs.length} · Rp ${rupiah(sum)})</button>${t.rute ? `<span class="tag warn">disunting</span><button type="button" class="lnk" data-rauto title="Buang suntingan, hitung lagi dari SK Transport">↺ otomatis dari SK</button>` : `<span class="tag">otomatis dari SK</span>`}</div>
    ${open ? `<div class="rt-legs">${legs.map(([k, v], i) => `<div class="rt-leg"><span class="muted">${i + 1}</span><input data-lg="k" data-li="${i}" value="${esc(k)}" placeholder="Keterangan lintasan / transport"><input type="number" min="0" step="1000" data-lg="v" data-li="${i}" value="${num(v) || ""}" placeholder="0"><span class="rt-mv"><button type="button" class="ib" data-lgmv="-1" data-li="${i}" title="Naikkan (keterangan &amp; biaya ikut pindah)" ${i ? "" : "disabled"}>↑</button><button type="button" class="ib" data-lgmv="1" data-li="${i}" title="Turunkan (keterangan &amp; biaya ikut pindah)" ${i < legs.length - 1 ? "" : "disabled"}>↓</button></span><button type="button" class="ib del" data-lgx="${i}" title="Hapus lintasan">×</button></div>`).join("")
      || `<div class="muted" style="font-size:12.5px">Belum ada lintasan.</div>`}<div><button type="button" class="btn sm" data-lgadd>+ Tambah lintasan / transport</button></div></div>` : ""}</div>`;
}
/** kampung tujuan: isian berkoma dengan pencarian ulang tiap kampung (data-ac="kamm"); pengawas dengan petugas → centang kampung yang diawasi */
function rabKamCell(doc: RabDoc, t: RabTrip): string {
  const all = t.peran === "Pengawas" && rabLink(t) ? rabSubKam(doc, t) : [];
  if (all.length){ const pk = new Set(rabPickOf(doc, t)), n = rabSubs(doc, t).length;
    return `<div class="rab-pick" title="Kampung petugas bawahan yang diawasi — minimal 1">${all.map(k => `<label class="${pk.has(k) ? "on" : ""}" data-kpick="${esc(k)}"><input type="checkbox" ${pk.has(k) ? "checked" : ""}${pk.has(k) && pk.size === 1 ? " disabled" : ""}> ${esc(rabKamNm(k))}</label>`).join("")}</div>
      <div class="lsub">${pk.size} dari ${all.length} kampung · ${n} petugas</div>`; }
  /* pengawas tidak mengetik kampung: tanpa petugas tertaut → centang dari kampung tujuan petugas (Pendata) di bagian ini */
  if (t.peran === "Pengawas"){ const pool = [...new Set([...doc.trips.filter(x => x.sec === t.sec && x.peran === "Pendata").flatMap(x => x.kam), ...t.kam])];
    if (!pool.length) return `<div class="lsub">Isi dulu kampung tujuan petugas — kampung pengawas dipilih dari situ.</div>`;
    const on = new Set(t.kam);
    return `<div class="rab-pick" title="Pilih kampung yang dikunjungi pengawas dari kampung tujuan petugas">${pool.map(k => `<label class="${on.has(k) ? "on" : ""}" data-kpick2="${esc(k)}"><input type="checkbox" ${on.has(k) ? "checked" : ""}> ${esc(rabKamNm(k))}</label>`).join("")}</div>
      <div class="lsub">${on.size} dari ${pool.length} kampung petugas${rabLink(t) ? "" : " · pilih nama pengawas dulu agar bisa ditautkan"}</div>`; }
  const kf = rabKamFilter(t);
  return `<textarea class="wrapin" rows="1" data-tf="kam" data-ac="kamm" ${kf ? `data-kf="${kf}"` : ""} autocomplete="off" placeholder="Ketik nama kampung, pisahkan koma" title="Urut rute; setelah koma ketik lagi untuk mencari kampung berikutnya">${esc(rabKamTxt(t))}</textarea>${t.kamBad.length ? `<div class="lsub bad">di luar SK: ${esc(t.kamBad.join(", "))}</div>` : ""}`;
}
/** pengawas: centang / lepas kampung yang diawasi, lalu jadwalnya langsung disusun ulang */
function rabPickToggle(doc: RabDoc, p: RabTrip, k: string, on: boolean): void {
  const cur = new Set(rabPickOf(doc, p)); on ? cur.add(k) : cur.delete(k);
  if (!cur.size){ toast("Pengawas minimal mengawasi 1 kampung.", "warn"); renderRab(); return; }
  const all = rabSubKam(doc, p); p.pick = all.filter(x => cur.has(x)); if (p.pick.length === all.length) delete p.pick;
  const au = rabPlanFor(doc, p); if (au){ if (JSON.stringify(p.kam) !== JSON.stringify(au.kam) || num(p.hari) !== au.hari) delete p.rute; p.pergi = au.pergi; p.hari = au.hari; p.kam = au.kam; p.kamBad = []; p.plan = au.plan; rabSetJenis(p); }
  else { const nk = all.filter(x => cur.has(x)); if (nk.join("\n") !== p.kam.join("\n")) delete p.rute; p.kam = nk; p.kamBad = []; delete p.plan; delete p.legOrd; rabSetJenis(p); }   // tanpa tanggal (BLN/TW/SUB): kampung = yang dicentang
  rabSave(); renderRab();
}
/** lintasan setelah urutan kampung ditukar: susun ulang dari SK, nominal suntingan dipertahankan untuk keterangan yang sama, lintasan tambahan ikut di akhir */
function rabKeepLegs(doc: RabDoc, t: RabTrip, old: [string, number][], oldKam: string[]): [string, number][] {
  /* lintasan "… dari A ke B" dicocokkan sebagai pasangan kampung tanpa arah, supaya nominalnya ikut walau arah berbalik */
  const nk = (s: string) => { const x = acNorm(s).replace(/\s+/g, " ").trim(), m = x.match(/^(.*?)\bdari (?:kampung )?(.+?) ke (?:kampung )?(.+)$/); return m ? m[1].trim() + "|" + [m[2].trim(), m[3].trim()].sort().join("~") : x; }, auto = rabAutoLegs(doc, t), used = new Set<number>();
  const out = auto.map(([k, v]): [string, number] => { const i = old.findIndex(([ok], j) => !used.has(j) && nk(ok) === nk(k)); if (i < 0) return [k, v]; used.add(i); return [k, num(old[i][1])]; });
  const autoOld = new Set(rabAutoLegs(doc, { ...t, kam: oldKam }).map(([k]) => nk(k)));
  old.forEach(([k, v], j) => { if (!used.has(j) && !autoOld.has(nk(k)) && (String(k).trim() || num(v))) out.push([k, num(v)]); });
  return out;
}
interface RabCost { tr: number; uh: number; inap: number; hotel: number; jml: number }
function rabTripCost(doc: RabDoc, t: RabTrip): RabCost { const n = compute(rabTripRec(doc, t))._num; return { tr: n.totTr, uh: n.totUH, inap: n.totInap, hotel: n.totHotel, jml: n.jml }; }
/** kebutuhan per detil POK untuk satu RAB */
/** BLN/TW/SUB: pengali Banyak Rutinan Setahun bagian Perjadin (≥ 1); selain itu 1 */
const rabMul = (doc: RabDoc, sec: RabSec): number => doc.jk === "rutin" && RAB_DEF[sec]?.trip ? Math.max(1, Math.floor(num(doc.rutin?.[sec])) || 1) : 1;
/** Total RAB Perjadin satu bagian sebelum dikali rutinan */
const rabSecBase = (doc: RabDoc, sec: RabSec): number => RAB_DEF[sec].trip ? doc.trips.filter(t => t.sec === sec).reduce((s, t) => s + rabTripCost(doc, t).jml, 0) : doc.items.filter(l => l.sec === sec).reduce((s, l) => s + rabLineTot(l), 0);
function rabNeed(doc: RabDoc): Record<string, number> {
  const o: Record<string, number> = {};
  for (const l of doc.items) if (l.key) o[l.key] = (o[l.key] || 0) + rabLineTot(l);
  for (const t of doc.trips) if (t.key) o[t.key] = (o[t.key] || 0) + rabTripCost(doc, t).jml * rabMul(doc, t.sec);
  return o;
}
/** Total Anggaran bagian (Perjadin BLN/TW/SUB: × Banyak Rutinan Setahun) */
const rabSecTot = (doc: RabDoc, sec: RabSec): number => rabSecBase(doc, sec) * rabMul(doc, sec);
const rabTotal = (doc: RabDoc): number => RAB_SECS.reduce((s, x) => s + rabSecTot(doc, x.id), 0);
/** kebutuhan semua RAB tahun ini per detil (+ nama RAB yang memakainya) */
function rabNeedAll(): Record<string, { v: number; docs: string[] }> {
  const o: Record<string, { v: number; docs: string[] }> = {};
  for (const d of rabDB) for (const [k, v] of Object.entries(rabNeed(d))){ const x = o[k] ||= { v: 0, docs: [] }; x.v += v; if (!x.docs.includes(d.nama)) x.docs.push(d.nama); }
  return o;
}
/* kebutuhan > pagu detil → Permintaan Revisi otomatis (status Diajukan, ditandai auto); diperbarui / dihapus mengikuti RAB.
   Yang sudah Disetujui/Ditolak tidak diubah lagi. */
function rabSyncRev(): void {
  const need = rabNeedAll(), M = detMap();
  for (const [k, x] of Object.entries(need)){
    const d = M[k]; if (!d) continue;
    const pg = rabPagu(d), r = revDB.find(y => y.auto === "rab" && y.key === k);
    if (x.v > pg){
      const ket = `Otomatis dari RAB (${x.docs.join("; ")}): kebutuhan Rp ${rupiah(x.v)} melebihi pagu${d.blokir ? " (diblokir)" : ""} Rp ${rupiah(pg)} — kurang Rp ${rupiah(x.v - pg)}.`;
      if (!r) revDB.push({ _id: newId(), tgl: today(), key: k, mak: d.a.mak, akun: d.a.nama, namaLama: d.u, jmlLama: d.j, namaBaru: d.u, vol: 1, sat: "Paket", harga: x.v, jmlBaru: x.v, ket, status: "Diajukan", auto: "rab" });
      else if (r.status === "Diajukan"){ r.vol = 1; r.harga = x.v; r.jmlBaru = x.v; r.ket = ket; }
    } else if (r && r.status === "Diajukan") revDB = revDB.filter(y => y !== r);
  }
  revDB = revDB.filter(y => !(y.auto === "rab" && y.status === "Diajukan" && !need[y.key]));
}
const rabSave = (): void => { rabSyncMonths(); rabSyncRev(); persistAng(); const i = document.getElementById("rabSaveInfo"); if (i) i.textContent = ""; };
/** tebak detil dari uraian (kata yang sama), selain itu detil pertama yang boleh */
function rabGuessKey(dets: Detil[], text: string): string {
  const toks = acNorm(text).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !["honor", "biaya", "belanja", "untuk", "dan"].includes(w));
  let best: Detil | undefined, sc = 0;
  for (const d of dets){ const h = acNorm(d.u), s = toks.filter(w => h.includes(w)).length; if (s > sc){ sc = s; best = d; } }
  return (best || dets[0])?.key || "";
}

/* ---------- tampilan ---------- */
/** jenis menurut label kampung SK Transport: semua kampung berlabel Lokal → Lokal, selain itu (atau ada kampung di luar SK) → Remote */
function rabAutoJenis(t: RabTrip): "Lokal" | "Remote" | null {
  const M = kamByKey(), ks = t.kam.map(k => M[k]).filter((k): k is Kampung => !!k);
  if (!ks.length && !t.kamBad.length) return null;
  return !t.kamBad.length && ks.length && ks.every(kamLokal) ? "Lokal" : "Remote";
}
/** jenis terkunci: judul bagian Lokal / Remote, atau otomatis dari label kampung; hanya Translok+Uhar (pelatihan / transport lokal + uang harian) yang boleh dipilih sendiri */
const rabJenisFree = (sec: RabSec): boolean => !RAB_DEF[sec].fix && sec !== "pemut" && sec !== "sup";
/** kampung yang boleh dipilih: Perjadin Lokal / jenis Translok+Uhar → hanya kampung berlabel Lokal; Perjadin Remote → kampung berlabel Lokal tidak boleh */
function rabKamFilter(t: RabTrip): "" | "lokal" | "remote" { const f = RAB_DEF[t.sec]?.fix; return f === "Lokal" || t.jenis === JEN_TU ? "lokal" : f === "Remote" ? "remote" : ""; }
function rabJenisOf(t: RabTrip): RabTrip["jenis"] { const f = RAB_DEF[t.sec]?.fix; if (f) return f; if (t.jenis === JEN_TU && rabJenisFree(t.sec)) return JEN_TU; return rabAutoJenis(t) || t.jenis || RAB_DEF[t.sec]?.jenis || "Lokal"; }
function rabSetJenis(t: RabTrip): boolean { const j = rabJenisOf(t); if (t.jenis === j) return false; t.jenis = j; if (j !== "Remote"){ t.hotel = 0; t.hotelTarif = 0; } delete t.rute; return true; }
/** perbaikan data lama: bagian "pel" → "bahan", orang × volume → volume, jenis mengikuti judul bagian / label kampung */
function rabMigrate(): boolean {
  let ch = false;
  rabDB.forEach(d => {
    if (d.secs?.includes("pel")){ d.secs = [...new Set(d.secs.map(s => s === "pel" ? "bahan" : s))] as RabSec[]; ch = true; }
    d.items.forEach(l => { if (l.sec === "pel"){ l.sec = "bahan"; ch = true; } if (num(l.org) !== 1){ l.vol = Math.max(0, num(l.org || 1)) * num(l.vol); l.org = 1; ch = true; } });
    d.trips.forEach(t => { if (rabSetJenis(t)) ch = true; });
  });
  if (rabView === "pel") rabView = "bahan";
  return ch;
}
function renderRab(): void {
  if (rabMigrate()) rabSave();
  angYearUI();
  if (rabCur && !rabDoc()) rabCur = null;
  const doc = rabDoc(), ros = rabRos();
  $("#rabDocs").innerHTML = rabDB.filter(d => rabRoOk(d.ro)).map(d => `<button type="button" class="rabdoc ${d._id === rabCur ? "on" : ""}" data-rd="${esc(d._id)}"><b>${esc(d.nama || "(tanpa nama)")}</b><small>${esc(d.ro)} · Rp ${rupiah(rabTotal(d))}</small></button>`).join("")
    + `<button type="button" class="rabdoc new" data-rnew><b>+ RAB baru</b><small>pilih MAK / RO dulu</small></button>`;
  const roCur = $<HTMLSelectElement>("#rabRo").value;
  $("#rabRo").innerHTML = `<option value="">— Pilih MAK / RO —</option>` + ros.map(([k, n]) => `<option value="${esc(k)}">${esc(k)} ${esc(roTitle(n).slice(0, 70))}</option>`).join("");
  const neu = $("#rabHead").dataset.new === "1" || !doc;
  $("#rabHead").classList.toggle("isnew", neu);
  if (doc && !neu){ $<HTMLSelectElement>("#rabRo").value = doc.ro; $("#rabNama").value = doc.nama; $<HTMLSelectElement>("#rabJk").value = doc.jk || ""; }
  else { $<HTMLSelectElement>("#rabRo").value = roCur; }
  { const si = $("#rabSaveInfo"); if (si.dataset.d !== (doc?._id || "")){ si.textContent = ""; si.dataset.d = doc?._id || ""; } }
  $("#rabMake").hidden = !neu; $("#rabNewCancel").hidden = !neu || !doc; $("#rabDocAct").hidden = neu;
  /* Belanja Dukman: RO dikunci ke 2886 — satu RO → langsung terpilih & tidak bisa diganti */
  { const lock = rabMode === "dukman" && ros.length === 1; if (lock && neu && !$<HTMLSelectElement>("#rabRo").value) $<HTMLSelectElement>("#rabRo").value = ros[0][0];
    $<HTMLInputElement>("#rabRoQ").readOnly = lock; $("#rabRoQ").title = lock ? `Belanja Dukman khusus RO ${ros[0][0]}` : rabMode === "dukman" ? `Belanja Dukman: hanya RO ${RO_DUKMAN}.*` : `RAB PPIS: semua RO kecuali ${RO_DUKMAN} (Dukungan Manajemen — buka menu Belanja Dukman)`;
    $("#rabTtl").textContent = rabMode === "dukman" ? `Belanja Dukman — RO ${RO_DUKMAN}` : "RAB PPIS — Rencana Anggaran Biaya"; }
  rabSecPickUI(doc, neu);
  if (document.activeElement !== $("#rabRoQ")){ const r0 = $<HTMLSelectElement>("#rabRo").value; $("#rabRoQ").value = r0 ? `${r0} ${roTitle(rabRoNama(r0))}` : ""; }
  $("#rabTabs").hidden = $("#rabBody").hidden = neu;
  $("#rabHint").innerHTML = neu && !ros.length ? `<span class="bad">POK T.A. ${esc(angYear)} tidak berisi RO ${rabMode === "dukman" ? RO_DUKMAN : "selain " + RO_DUKMAN} untuk ${esc(rabModeNm())}.</span>` : neu ? `Langkah 1: pilih <b>MAK / RO</b> ${rabMode === "dukman" ? `(${RO_DUKMAN}.…, Dukungan Manajemen)` : `(mis. 2902.BMA.006; RO ${RO_DUKMAN} ada di menu Belanja Dukman)`} — pagu setiap baris RAB diambil dari detil POK RO ini (T.A. ${esc(angYear)}). Kebutuhan boleh melebihi pagu; kekurangannya otomatis dicatat di <b>Permintaan Revisi</b>.` : "";
  if (neu || !doc){ $("#rabPagu").innerHTML = ""; return; }
  const need = rabNeed(doc), roDet = pokDetil().filter(d => d.a.ro === doc.ro), pg = roDet.reduce((s, d) => s + rabPagu(d), 0), tot = rabTotal(doc);
  const nRev = revDB.filter(r => r.auto === "rab" && Object.keys(need).includes(r.key)).length;
  $("#rabPagu").innerHTML = `<div class="ts"><small>Pagu RO ${esc(doc.ro)}</small><b>Rp ${rupiah(pg)}</b><span>${roDet.length} detil POK</span></div>
    <div class="ts"><small>Total RAB</small><b>Rp ${rupiah(tot)}</b><span>${doc.trips.length} perjalanan · ${doc.items.length} baris biaya</span></div>
    <div class="ts ${pg - tot < 0 ? "bad" : ""}"><small>Sisa pagu RO</small><b>${pg - tot < 0 ? "−" : ""}Rp ${rupiah(Math.abs(pg - tot))}</b><span>${nRev ? `${nRev} detil kurang → <a href="#" data-rgo="revisi">permintaan revisi</a>` : "semua detil cukup"}</span></div>`;
  { const ss = rabSecsOf(doc); if (RAB_DEF[rabView as RabSec] && !ss.includes(rabView as RabSec)) rabView = ss[0] || "rekap";
  $("#rabTabs").innerHTML = RAB_VIEWS.filter(([id]) => !RAB_DEF[id as RabSec] || ss.includes(id as RabSec)).map(([id, n]) => { const s = RAB_DEF[id as RabSec], c = s ? rabSecTot(doc, s.id) : 0;
    return `<button type="button" role="tab" aria-selected="${rabView === id}" data-rv="${id}" class="${rabView === id ? "on" : ""}">${esc(n)}${s ? `<i>${c ? rpShort(c).replace("Rp ", "") : "–"}</i>` : ""}</button>`; }).join("")
    + `<button type="button" class="add ${rabSecOpen ? "on" : ""}" data-rsecadd title="Tambah / kurangi bagian RAB">+ Bagian</button>`; }
  renderRabBody(doc);
}
function rabDetOpts(dets: Detil[], cur: string, need: Record<string, { v: number; docs: string[] }>): string {
  const M = detMap(), has = !cur || dets.some(d => d.key === cur);
  return `<option value="">— pilih pagu —</option>` + (has ? "" : `<option value="${esc(cur)}" selected>⚠ ${esc(M[cur]?.u || "detil tidak ada di RO/akun ini")}</option>`)
    + dets.map(d => { const s = rabPagu(d) - (need[d.key]?.v || 0);
      return `<option value="${esc(d.key)}" ${d.key === cur ? "selected" : ""}>${esc(d.u.slice(0, 58))} · ${esc(d.a.akun)} · pagu ${rupiah(rabPagu(d))}${s < 0 ? " · kurang " + rupiah(-s) : ""}</option>`; }).join("");
}
/** tabel cek pagu untuk detil yang dipakai bagian ini */
function rabPaguHtml(doc: RabDoc, keys: string[]): string {
  const M = detMap(), all = rabNeedAll(), mine = rabNeed(doc), ks = [...new Set(keys.filter(Boolean))];
  if (!ks.length) return "";
  return `<div class="rab-cek"><b>Cek pagu</b><table class="ltbl tight"><thead><tr><th>Detil POK</th><th class="num">Pagu</th><th class="num">RAB ini</th><th class="num">RAB lain</th><th class="num">Sisa</th></tr></thead><tbody>${ks.map(k => {
    const d = M[k]; if (!d) return `<tr><td colspan="5" class="bad">Detil tidak ditemukan di POK ${esc(angYear)}</td></tr>`;
    const v = mine[k] || 0, o = (all[k]?.v || 0) - v, s = rabPagu(d) - v - o, rv = revDB.find(r => r.auto === "rab" && r.key === k);
    return `<tr><td>${esc(d.u)}<div class="lsub">${esc(d.a.mak)} · ${esc(d.a.nama)}${d.blokir ? ` · <span class="bad">blokir</span>` : ""}</div></td><td class="num">${rupiah(rabPagu(d))}</td><td class="num">${rupiah(v)}</td><td class="num">${o ? rupiah(o) : "–"}</td>
      <td class="num"><b class="${s < 0 ? "bad" : ""}">${s < 0 ? "−" : ""}${rupiah(Math.abs(s))}</b>${s < 0 ? `<div class="lsub">${rv ? `revisi ${esc(rv.status.toLowerCase())}` : "revisi"}</div>` : ""}</td></tr>`; }).join("")}</tbody></table></div>`;
}
/* ---------- Belanja Modal: pajak per baris (DPP, PPN, PPh) & satu "Dibebankan pada" untuk semua baris ----------
   Jumlah (volume × harga) = nilai bruto termasuk PPN, dipakai untuk pagu RAB. DPP = Jumlah × 100/(100 + PPN%); PPN = DPP × PPN%;
   PPh = DPP × tarif PPh; Total bayar (diterima penyedia) = Jumlah − PPN − PPh (PPN & PPh dipungut / dipotong bendahara). */
const RAB_PPN = 11;   // PPN 12% × DPP nilai lain 11/12 (PMK 131/2024) = efektif 11%
const RAB_PPH: [number, string][] = [
  [0, "Tanpa PPh"],
  [0.5, "Final UMKM 0,5%"],                       // PP 55/2022, penyedia punya Suket
  [1.5, "PPh 22 · 1,5%"],                         // pembelian barang
  [3, "PPh 22 tanpa NPWP · 3%"],
  [2, "PPh 23 · 2%"],                             // jasa
  [4, "PPh 23 tanpa NPWP · 4%"],
  [1.75, "4(2) konstruksi kecil · 1,75%"],
  [2.65, "4(2) konstruksi menengah/besar · 2,65%"],
  [4.01, "4(2) konstruksi tanpa sertifikat · 4%"],
  [3.5, "4(2) konsultansi konstruksi · 3,5%"],
  [6, "4(2) konsultansi tanpa sertifikat · 6%"],
  [10, "4(2) sewa tanah/bangunan · 10%"],
];
/** tarif efektif (4,01 = kode pilihan "konstruksi tanpa sertifikat" agar beda dengan PPh 23 tanpa NPWP; tarifnya 4%) */
const rabPphPct = (v: unknown): number => { const n = num(v); return n === 4.01 ? 4 : n; };
const rabPphNm = (v: unknown): string => RAB_PPH.find(([k]) => k === num(v))?.[1] || `PPh ${String(num(v)).replace(".", ",")}%`;
/* Belanja Bahan & Belanja Kantor juga punya PPN / PPh (bawaan tanpa pajak), kecuali baris wajib pajak:
   akun Belanja Bahan (521211) atau Belanja Barang Persediaan Barang Konsumsi (521811) dengan Jumlah > Rp 2 juta → otomatis PPN 11% + PPh 22 1,5%
   (pembelian oleh bendahara di atas Rp 2 juta dipungut PPN & PPh 22); "Tanpa" tidak bisa dipilih, tarif PPh lain tetap boleh. */
const RAB_PAJAK_SEC: RabSec[] = ["modal", "bahan", "kantor"], RAB_WAJIB_AK = ["521211", "521811"], RAB_WAJIB_MIN = 2000000;
const rabLineAkun = (l: RabLine): string => String(detMap()[l.key]?.a.akun || "").trim();
const rabWajibPajak = (l: RabLine): boolean => RAB_WAJIB_AK.includes(rabLineAkun(l)) && rabLineTot(l) > RAB_WAJIB_MIN;
/** tarif PPN & PPh berlaku: isian baris → bawaan bagian (Modal 11% / 1,5%, lainnya tanpa pajak) → dipaksa ada bila wajib pajak */
function rabPjVal(l: RabLine): { ppn: number; pph: number } {
  const d = l.sec === "modal" ? { ppn: RAB_PPN, pph: 1.5 } : { ppn: 0, pph: 0 };
  let ppn = num(l.ppn ?? d.ppn), pph = num(l.pph ?? d.pph); if (rabWajibPajak(l)){ if (!ppn) ppn = RAB_PPN; if (!pph) pph = 1.5; }
  return { ppn, pph };
}
function rabPajak(l: RabLine): { dpp: number; ppn: number; pph: number; bayar: number } {
  const v = rabPjVal(l), jml = rabLineTot(l), dpp = Math.round(jml * 100 / (100 + v.ppn)), ppn = jml - dpp, pph = Math.floor(dpp * rabPphPct(v.pph) / 100);
  return { dpp, ppn, pph, bayar: jml - ppn - pph };
}
/** tabel baris biaya berpajak: Belanja Modal (satu "Dibebankan pada" di bawah tabel) · Pelatihan & Bahan / Belanja Kantor (detil per baris, di bawah uraian) */
function rabPajakHtml(doc: RabDoc, sec: RabSec): string {
  const L = doc.items.filter(l => l.sec === sec), P = L.map(rabPajak), S = (f: (x: ReturnType<typeof rabPajak>) => number) => rupiah(P.reduce((t, x) => t + f(x), 0));
  const satu = sec === "modal", ks = [...new Set(L.map(l => l.key))], nm = RAB_DEF[sec].n;
  return `<div class="hint" style="margin:0 0 8px"><b>Jumlah</b> = volume × harga (bruto, termasuk PPN) — dipakai untuk pagu. <b>DPP</b> = Jumlah × 100/(100+PPN); <b>PPN</b> 11% (12% × DPP nilai lain 11/12); <b>PPh</b> = DPP × tarif; <b>Total bayar</b> = Jumlah − PPN − PPh (diterima penyedia).${satu ? "" : ` Baris akun <b>521211 Belanja Bahan</b> / <b>521811 Barang Konsumsi</b> dengan Jumlah <b>lebih dari Rp 2 juta wajib pajak</b> — PPN 11% &amp; PPh 22 1,5% terpasang otomatis.`}</div>
    <div class="tblwrap"><table class="ltbl rabt rabitem rabmodal"><thead><tr><th style="width:30px">No</th><th>Uraian · volume × harga satuan${satu ? "" : " · dibebankan pada"}</th><th class="num" style="width:108px">Jumlah</th><th class="num" style="width:108px">DPP</th><th style="width:104px">PPN</th><th style="width:190px">PPh</th><th class="num" style="width:116px">Total bayar</th><th style="width:34px"></th></tr></thead>
    <tbody>${L.map((l, i) => { const p = P[i], v = rabPjVal(l), wj = rabWajibPajak(l); return `<tr data-rl="${esc(l.id)}" data-wj="${wj ? 1 : 0}"><td class="muted">${i + 1}</td><td><textarea class="wrapin" rows="1" data-lf="uraian" placeholder="Uraian barang / pekerjaan">${esc(l.uraian)}</textarea>
        <div class="rab-mq"><input type="number" min="0" step="any" data-lf="vol" value="${esc(l.vol)}" aria-label="Volume" title="Volume"><span class="rab-mq-s">${rabSatHtml(l)}</span><span class="muted">×</span><input type="number" min="0" step="1000" data-lf="harga" value="${esc(l.harga)}" aria-label="Harga satuan" title="Harga satuan (termasuk PPN)" placeholder="Harga satuan"></div>${satu ? "" : `<div class="rab-mk">${rabDetSel(sec, l.key, "lf")}</div>`}</td>
      <td class="num" data-o="jml"><b>${rupiah(rabLineTot(l))}</b>${wj ? `<div class="lsub"><span class="tag warn" title="Akun ${esc(rabLineAkun(l))} di atas Rp 2 juta: PPN & PPh dipungut">wajib pajak</span></div>` : ""}</td><td class="num" data-o="dpp">${rupiah(p.dpp)}</td>
      <td><select data-lf="ppn" aria-label="Tarif PPN">${[[RAB_PPN, "11%"], [0, "0%"]].map(([k, n]) => `<option value="${k}" ${v.ppn === k ? "selected" : ""} ${wj && !k ? "disabled" : ""}>${n}</option>`).join("")}</select><div class="lsub" data-o="ppn">${rupiah(p.ppn)}</div></td>
      <td><select data-lf="pph" aria-label="Jenis & tarif PPh">${RAB_PPH.map(([k, n]) => `<option value="${k}" ${v.pph === k ? "selected" : ""} ${wj && !k ? "disabled" : ""}>${esc(n)}</option>`).join("")}</select><div class="lsub" data-o="pph">${rupiah(p.pph)}</div></td>
      <td class="num" data-o="bayar"><b>${rupiah(p.bayar)}</b></td><td><button type="button" class="ib del" data-rdel title="Hapus baris">${IC.del}</button></td></tr>`; }).join("")
      || `<tr><td colspan="8" class="muted" style="text-align:center;padding:18px">Belum ada baris. Pakai <b>Tambah cepat</b> atau <b>+ Tambah baris</b>.</td></tr>`}</tbody>
    <tfoot><tr><td></td><td><b>Jumlah ${esc(nm)}</b></td><td class="num" data-o="tot"><b>${rupiah(rabSecBase(doc, sec))}</b></td><td class="num" data-o="tdpp">${S(x => x.dpp)}</td><td class="num" data-o="tppn">${S(x => x.ppn)}</td><td class="num" data-o="tpph">${S(x => x.pph)}</td><td class="num" data-o="tbayar"><b>${S(x => x.bayar)}</b></td><td></td></tr>
      ${satu ? `<tr class="rab-keyrow"><td></td><td colspan="7"><div class="rt2-key"><span>Dibebankan pada<br><small class="muted">(semua baris)</small></span><div>${rabDetQ(sec, ks.length === 1 ? ks[0] : "", `data-skl="1" aria-label="Detil POK semua baris ${esc(nm)}"`, ks.length > 1)}</div></div></td></tr>` : ""}</tfoot></table></div>
    <div class="rab-pre" style="margin-top:8px"><button type="button" class="btn sm" data-radd>+ Tambah baris</button> <span class="muted">Tambah cepat:</span> ${(RAB_PRESET[sec] || []).map(([u], i) => `<button type="button" class="btn sm" data-rpre="${i}">+ ${esc(u)}</button>`).join(" ")}</div>` + rabPaguHtml(doc, L.map(l => l.key));
}
/** ketik volume / harga → perbarui DPP, PPN, PPh, total bayar baris itu & jumlah di kaki tabel tanpa menggambar ulang;
    bila status wajib pajak berubah (melewati Rp 2 juta) → gambar ulang supaya pilihan pajak ikut terkunci / terbuka */
function rabPajakPatch(l: RabLine): void {
  const doc = rabDoc(); if (!doc) return; const tr = document.querySelector<HTMLElement>(`#rabBody tr[data-rl="${l.id}"]`); if (!tr) return;
  if (tr.dataset.wj !== (rabWajibPajak(l) ? "1" : "0")){ rabLater(); return; }
  const p = rabPajak(l), set = (root: ParentNode, o: string, h: string) => { const c = root.querySelector(`[data-o="${o}"]`); if (c) c.innerHTML = h; };
  set(tr, "dpp", rupiah(p.dpp)); set(tr, "ppn", rupiah(p.ppn)); set(tr, "pph", rupiah(p.pph)); set(tr, "bayar", `<b>${rupiah(p.bayar)}</b>`);
  const P = doc.items.filter(x => x.sec === l.sec).map(rabPajak), ft = document.querySelector("#rabBody tfoot"); if (!ft) return;
  set(ft, "tdpp", rupiah(P.reduce((t, x) => t + x.dpp, 0))); set(ft, "tppn", rupiah(P.reduce((t, x) => t + x.ppn, 0))); set(ft, "tpph", rupiah(P.reduce((t, x) => t + x.pph, 0))); set(ft, "tbayar", `<b>${rupiah(P.reduce((t, x) => t + x.bayar, 0))}</b>`);
}
/* ---------- Belanja Lembur: satu baris per pegawai (bukan mitra) · satuan selalu Jam · dibebankan otomatis ke detil lembur (akun 51 hanya punya satu detil) ---------- */
function rabLemburFix(doc: RabDoc, dets: Detil[]): boolean {
  const k = dets[0]?.key || ""; let ch = false;
  for (const l of doc.items) if (l.sec === "lembur"){ if (l.sat !== "Jam"){ l.sat = "Jam"; delete l.satX; ch = true; } if (k && l.key !== k){ l.key = k; ch = true; } if (l.nama == null){ l.nama = ""; ch = true; } }
  return ch;
}
function rabLemburHtml(doc: RabDoc, dets: Detil[]): string {
  if (rabLemburFix(doc, dets)) rabSave();
  const L = doc.items.filter(l => l.sec === "lembur"), tot = L.reduce((s, l) => s + rabLineTot(l), 0), d = dets[0];
  return `<div class="hint" style="margin:0 0 8px">${d ? `Semua baris otomatis dibebankan ke <b>${esc(d.u)}</b> <span class="muted">(${esc(d.a.mak)})</span>.` : `<span class="bad">RO ini tidak punya detil POK lembur — baris tetap bisa diisi, tetapi belum dibebankan ke pagu.</span>`} Satuan selalu <b>Jam</b>; nama hanya pegawai (bukan mitra).</div>
    <div class="tblwrap"><table class="ltbl rabt rabitem"><thead><tr><th style="width:30px">No</th><th style="width:28%">Nama pegawai</th><th>Uraian</th><th style="width:100px">Volume</th><th style="width:70px">Satuan</th><th style="width:130px">Harga satuan</th><th class="num" style="width:120px">Jumlah</th><th style="width:34px"></th></tr></thead>
    <tbody>${L.map((l, i) => `<tr data-rl="${esc(l.id)}"><td class="muted">${i + 1}</td><td><input data-lf="nama" data-ac="organik" autocomplete="off" value="${esc(l.nama || "")}" placeholder="Ketik / pilih pegawai"></td><td><textarea class="wrapin" rows="1" data-lf="uraian">${esc(l.uraian)}</textarea></td><td><input type="number" min="0" step="any" data-lf="vol" value="${esc(l.vol)}" title="Jumlah jam lembur"></td><td>Jam</td><td><input type="number" min="0" step="1000" data-lf="harga" value="${esc(l.harga)}" title="Tarif uang lembur per jam"></td><td class="num" data-o="jml"><b>${rupiah(rabLineTot(l))}</b></td><td><button type="button" class="ib del" data-rdel title="Hapus baris">${IC.del}</button></td></tr>`).join("")
      || `<tr><td colspan="8" class="muted" style="text-align:center;padding:18px">Belum ada baris. Klik <b>+ Tambah pegawai</b>.</td></tr>`}</tbody>
    <tfoot><tr><td></td><td colspan="5"><b>Jumlah Belanja Lembur</b></td><td class="num" data-o="tot"><b>${rupiah(tot)}</b></td><td></td></tr></tfoot></table></div>
    <div class="actions" style="justify-content:flex-start;margin-top:8px"><button type="button" class="btn sm" data-radd>+ Tambah pegawai</button></div>` + rabPaguHtml(doc, L.map(l => l.key));
}
function renderRabBody(doc: RabDoc): void {
  const el = $("#rabBody"), def = RAB_DEF[rabView as RabSec];
  if (rabView === "rekap"){ el.innerHTML = rabRekapHtml(doc); return; }
  if (rabView === "timeline"){ el.innerHTML = rabTimelineHtml(doc); return; }
  if (!def){ rabView = rabSecsOf(doc)[0] || "rekap"; renderRabBody(doc); return; }
  const dets = rabDetils(doc, def.id), need = rabNeedAll();
  const head = `<div class="rab-sh"><h3>${esc(def.n)}</h3><span class="muted">Pagu yang bisa dipilih: akun <b>${esc(rabAkTxt(def.id, rabAkMoOf(doc.ro)))}</b> di RO ${esc(doc.ro)}</span></div>`
    + (dets.length ? "" : `<div class="rpd-warn">⚠ RO ${esc(doc.ro)} tidak punya detil POK akun ${esc(rabAkTxt(def.id, rabAkMoOf(doc.ro)))} di T.A. ${esc(angYear)}. Baris tetap bisa diisi, tetapi belum dibebankan ke pagu.</div>`);
  if (def.id === "lembur"){ el.innerHTML = head + rabLemburHtml(doc, dets) + rabSecBlnHtml(doc, def.id); return; }
  if (RAB_PAJAK_SEC.includes(def.id)){ el.innerHTML = head + rabPajakHtml(doc, def.id) + rabSecBlnHtml(doc, def.id); return; }
  if (!def.trip){
    const L = doc.items.filter(l => l.sec === def.id), tot = L.reduce((s, l) => s + rabLineTot(l), 0);
    el.innerHTML = head + `<div class="rab-pre"><span class="muted">Tambah cepat:</span> ${(RAB_PRESET[def.id] || []).map(([u], i) => `<button type="button" class="btn sm" data-rpre="${i}">+ ${esc(u)}</button>`).join(" ")}</div>
      <div class="tblwrap"><table class="ltbl rabt rabitem"><thead><tr><th style="width:30px">No</th><th>Uraian</th><th style="width:90px">Volume</th><th style="width:120px">Satuan</th><th style="width:130px">Harga satuan</th><th class="num" style="width:120px">Jumlah</th><th style="width:32%">Dibebankan pada (detil POK)</th><th style="width:34px"></th></tr></thead>
      <tbody>${L.map((l, i) => `<tr data-rl="${esc(l.id)}"><td class="muted">${i + 1}</td><td><textarea class="wrapin" rows="1" data-lf="uraian">${esc(l.uraian)}</textarea></td><td><input type="number" min="0" step="any" data-lf="vol" value="${esc(l.vol)}" title="Volume langsung, mis. 12 OK untuk 12 orang × 1 kegiatan"></td><td>${rabSatHtml(l)}</td><td><input type="number" min="0" step="1000" data-lf="harga" value="${esc(l.harga)}"></td><td class="num" data-o="jml"><b>${rupiah(rabLineTot(l))}</b></td><td>${rabDetSel(def.id, l.key, "lf")}</td><td><button type="button" class="ib del" data-rdel title="Hapus baris">${IC.del}</button></td></tr>`).join("")
        || `<tr><td colspan="8" class="muted" style="text-align:center;padding:18px">Belum ada baris. Pakai <b>Tambah cepat</b> atau <b>+ Tambah baris</b>.</td></tr>`}</tbody>
      <tfoot><tr><td></td><td colspan="4"><b>Jumlah ${esc(def.n)}</b></td><td class="num" data-o="tot"><b>${rupiah(tot)}</b></td><td colspan="2"></td></tr></tfoot></table></div>
      <div class="actions" style="justify-content:flex-start;margin-top:8px"><button type="button" class="btn sm" data-radd>+ Tambah baris</button></div>` + rabPaguHtml(doc, L.map(l => l.key)) + rabSecBlnHtml(doc, def.id);
    return;
  }
  rabUniqRencana(doc);
  const rut = doc.jk === "rutin";   // BLN/TW/SUB: tanggal berangkat tidak diisi di RAB — diisi saat Jadikan Surat Tugas
  const T = doc.trips.filter(t => t.sec === def.id), costs = T.map(t => rabTripCost(doc, t)), tot = costs.reduce((s, c) => s + c.jml, 0);
  const pmls = T.filter((t, i) => t.peran === "Pengawas" && rabLink(t) && T.findIndex(x => x.peran === "Pengawas" && rabLink(x) === rabLink(t)) === i);
  const clash = rabClashAll(doc), nClash = T.filter(t => clash.get(t)?.length).length;
  const conflicts = T.map(t => [rabTripWarn(doc, t), ...(clash.get(t) || []).map(m => "✕ " + m), rabPlanWarn(doc, t)].filter(Boolean).join("\n"));
  el.innerHTML = head + (nClash ? `<div class="rpd-warn" style="border-color:var(--danger);color:var(--danger)">✕ ${nClash} perjalanan <b>bentrok</b> (petugas tidak boleh di kampung & tanggal yang sama, kecuali pengawas dengan petugas yang dibawahinya, dan tidak boleh sudah punya surat tugas lain di rentang itu). Selesaikan dulu sebelum membuat surat tugas.</div>` : "") + `<div class="rab-pre">${def.peran.map(p => `<button type="button" class="btn sm ${p === "Pendata" ? "" : "pri"}" data-radd="${p}">+ ${p}</button>`).join(" ")} <button type="button" class="btn sm" data-rrekap title="Lihat pengawas, petugas yang dibawahi & kampung yang didatangi">Rekap petugas</button>
      <span class="spacer"></span><label class="rab-inl">Uang harian/hari<input type="number" min="0" step="1000" id="rabUh" value="${esc(doc.uh ?? "")}" placeholder="${rupiah(defUH())}"></label>
      <label class="rab-inl">Inap tanpa hotel/malam<input type="number" min="0" step="1000" id="rabInap" value="${esc(doc.inap ?? "")}" placeholder="${rupiah(defInap())}"></label></div>
    <div class="hint" style="margin:-2px 0 8px">Transport kampung otomatis dari SK Transport mengikuti <b>urutan rute</b> (Lokal / Translok+Uhar: tarif × hari; Remote: ½ tarif pergi &amp; pulang + lintasan antar kampung). Urutan kampung bisa digeser dengan ‹ ›; tiap lintasan dan biayanya bisa diubah, ditambah atau dihapus lewat <b>Lintasan &amp; biaya transport</b>. Kosongkan uang harian / inap untuk memakai tarif di Pengaturan. Satu pengawas boleh membawahi beberapa petugas: pilih pengawas yang sama pada tiap petugas, lalu klik <b>Sesuaikan jadwal pengawas</b> agar pengawas berada di kampung yang sama dengan petugasnya pada tanggal yang sama.</div>
    <div class="tblwrap"><table class="ltbl rabt rabtrip"><thead><tr><th style="width:30px">No</th><th style="width:132px">Peran</th><th style="width:22%">Petugas</th><th style="width:14%">Pengawas</th><th style="width:20%">Kampung tujuan (urut rute)</th>${rut ? "" : `<th style="width:142px">Berangkat</th>`}<th style="width:64px">Hari</th><th class="num" style="width:132px">Biaya</th><th style="width:36px"></th></tr></thead>
    <tbody>${T.map((t, i) => { const c = costs[i], w = conflicts[i];
      return `<tr data-rt="${esc(t.id)}" class="rt1 ${w ? "warn" : ""}"><td class="muted" rowspan="2">${i + 1}</td>
      <td><select data-tf="peran">${def.peran.map(p => `<option ${t.peran === p ? "selected" : ""}>${p}</option>`).join("")}</select></td>
      <td><textarea class="wrapin ${t.nama && !t.c && !t.rencana ? "bad" : ""}" rows="1" data-tf="nama" data-ac="${def.id === "luar" ? "rabpegp" : "rabpeg"}" autocomplete="off" placeholder="${def.id === "luar" ? "Cari nama pegawai, atau RencanaPetugas" : "Cari nama, atau RencanaPengawas / RencanaPetugas"}">${esc(rabPegNama(t))}</textarea>${t.rencana ? `<div class="lsub">Rencana — petugas belum ditentukan, tidak bisa dijadikan surat tugas</div>` : ""}</td>
      <td>${t.peran === "Pendata" ? `<select data-tf="pml" title="Pendata boleh tanpa pengawas"><option value="">— tanpa pengawas —</option>${pmls.map(p => `<option value="${esc(rabLink(p))}" ${rabLink(p) === t.pml ? "selected" : ""}>${esc(rabPegNama(p).split(",")[0])}</option>`).join("")}</select>` : (() => { const n = t.peran === "Pengawas" && rabLink(t) ? T.filter(x => x.peran === "Pendata" && x.pml === rabLink(t)).length : 0; return n ? `<span class="tag" title="Jadwal pengawas mengikuti kampung petugasnya per tanggal">membawahi ${n} petugas</span>` : `<span class="muted">–</span>`; })()}</td>
      <td>${rabKamCell(doc, t)}</td>
      ${rut ? "" : `<td><input type="date" data-tf="pergi" value="${esc(t.pergi)}"></td>`}
      <td><input type="number" min="1" step="1" data-tf="hari" value="${esc(t.hari)}"></td>
      <td class="num" data-o="biaya" rowspan="2">${rabBiayaHtml(doc, t, c, w)}</td>
      <td rowspan="2"><button type="button" class="ib del" data-rdel title="Hapus">${IC.del}</button></td></tr>
      <tr data-rt="${esc(t.id)}" class="rt2 ${w ? "warn" : ""}"><td colspan="${rut ? 5 : 6}">${rabRuteHtml(doc, t)}<div class="rt2-in">
        ${def.id === "luar" ? `<label>Hotel <input type="number" min="0" step="1" data-tf="hotel" value="${esc(t.hotel || "")}" placeholder="0" style="width:56px"> malam ×<input type="number" min="0" step="1000" data-tf="hotelTarif" value="${esc(t.hotelTarif || "")}" placeholder="tarif" style="width:110px"></label>` : ""}
        ${rabKepala(t) && t.jenis !== "Lokal" && t.jenis !== JEN_TU ? `<label title="Petugas ini berperan Kepala: isi nominal penginapan per malam sendiri; kosong = tarif inap RAB (${rupiah(doc.inap ?? defInap())})">Penginapan Kepala / malam <input type="number" min="0" step="1000" data-tf="inapNom" value="${esc(t.inapNom || "")}" placeholder="${rupiah(doc.inap ?? defInap())}" style="width:120px"></label>` : ""}
        ${def.id === "luar" ? `<label>Tiket / transport <input type="number" min="0" step="1000" data-tf="tr" value="${esc(t.tr || "")}" placeholder="0" style="width:110px"></label>` : ""}
        </div></td></tr>`; }).join("")
      || `<tr><td colspan="${rut ? 8 : 9}" class="muted" style="text-align:center;padding:18px">Belum ada perjalanan. Tambahkan ${def.peran.map(p => `<b>${p}</b>`).join(" / ")} di atas.</td></tr>`}</tbody>
    <tfoot><tr><td></td><td colspan="${rut ? 5 : 6}"><b>Jumlah ${esc(def.n)}</b> <span class="muted">(${T.length} perjalanan · ${new Set(T.map(t => t.c || t.nama)).size} orang)</span></td><td class="num" data-o="tot"><b>${rupiah(tot)}</b></td><td></td></tr>
      <tr class="rab-keyrow"><td></td><td colspan="${rut ? 7 : 8}"><div class="rt2-key"><span>Dibebankan pada<br><small class="muted">(semua perjalanan)</small></span><div>${rabSecKeySel(def.id, T)}</div></div></td></tr></tfoot></table></div>
    <div class="actions" style="justify-content:flex-start;margin-top:8px"><button type="button" class="btn sm pri" data-rst="${def.id}" ${T.length ? "" : "disabled"} title="Buat surat tugas dari bagian ${esc(def.n)} ini: langsung masuk Daftar Surat Tugas (Terlampir otomatis bila petugas sekampung & setanggal persis)">Jadikan Surat Tugas</button>${def.peran.includes("Pendata") ? ` <button type="button" class="btn sm" data-rpml title="Tanggal &amp; kampung pengawas disusun mengikuti semua petugas yang dibawahinya: pada tanggal yang sama pengawas berada di kampung yang sama dengan petugasnya">Sesuaikan jadwal pengawas</button>` : ""}<span class="spacer"></span></div>` + rabRutinHtml(doc, def.id) + rabPaguHtml(doc, T.map(t => t.key)) + rabSecBlnHtml(doc, def.id);
}
/** satuan: pilihan baku + "Lainnya…" yang memunculkan isian bebas */
function rabSatHtml(l: RabLine): string {
  const other = !!l.satX || (!!l.sat && !RAB_SAT.includes(l.sat));
  return `<select data-lf="satSel" aria-label="Satuan"><option value="">—</option>${RAB_SAT.map(s => `<option ${!other && l.sat === s ? "selected" : ""}>${s}</option>`).join("")}<option value="__x" ${other ? "selected" : ""}>Lainnya…</option></select>`
    + (other ? `<input data-lf="sat" value="${esc(l.sat)}" placeholder="Ketik satuan" class="rab-satx" aria-label="Satuan lainnya">` : "");
}
/** pilihan detil POK + nama detil terpilih ditulis penuh di bawahnya (pilihan di daftar dipotong) */
/** satu pilihan detil POK untuk semua perjalanan di bagian ini (baris paling bawah); beda-beda → "campur" */
/** kolom pencarian detil POK (ketik huruf / angka: uraian, MAK, kode akun, nama akun) — pilihan dari daftar detil bagian ini; tampil sekali (uraian + MAK) */
function rabDetQ(sec: RabSec, cur: string, attrs: string, mixed = false): string {
  const d = cur ? detMap()[cur] : undefined;
  return `<div class="rab-dq"><textarea class="wrapin" rows="1" data-ac="rabdet" data-dsec="${sec}" ${attrs} autocomplete="off" spellcheck="false" placeholder="${mixed ? "Beda-beda — ketik untuk menyamakan semua…" : "Ketik uraian, MAK, atau kode akun…"}" title="Ketik huruf / angka untuk mencari detil POK">${esc(d ? d.u : "")}</textarea>${d ? `<div class="lsub">${esc(d.a.mak)} · ${esc(d.a.nama)}</div>` : cur ? `<div class="lsub bad">detil tidak ada di POK ${esc(angYear)}</div>` : ""}</div>`;
}
/** isian pencarian detil → kunci detil (dari pilihan daftar, atau teks yang cocok persis / satu-satunya yang cocok); null = tidak ketemu */
function rabDetResolve(el: HTMLElement, sec: RabSec): string | null {
  const doc = rabDoc(); if (!doc) return null; const v = acNorm((el as HTMLTextAreaElement).value).trim(); if (!v) return "";
  const dets = rabDetils(doc, sec), k = el.dataset.key, byKey = dets.find(d => d.key === k);
  if (byKey && acNorm(byKey.u).trim() === v) return byKey.key;
  const exact = dets.filter(d => acNorm(d.u).trim() === v); if (exact.length === 1) return exact[0].key;
  const toks = v.split(/\s+/), hit = dets.filter(d => { const h = acNorm([d.u, d.a.mak, d.a.akun, d.a.nama].join(" ")); return toks.every(t => h.includes(t)); });
  return hit.length === 1 ? hit[0].key : null;
}
/** Rekap petugas (hanya lihat): satu baris per petugas — Pengawas · Kampung pengawas · Petugas · Kampung petugas; petugas tanpa pengawas di akhir.
    Bisa disalin (tombol Salin): teks berkolom tab → tempel langsung ke Excel / Word / WhatsApp. */
let rrkRows: string[][] = [];
function rabRekapPetugas(doc: RabDoc, sec: RabSec): void {
  const T = doc.trips.filter(t => t.sec === sec), nm = (t: RabTrip): string => rabPegNama(t).split(",")[0] || "(belum diisi)";
  const kam = (t: RabTrip): string => t.kam.map(rabKamNm).join(", ");
  const tgl = (t: RabTrip): string => { const a = isoDate(t.pergi), b = rabTripEnd(t); return a ? fmtDate(a) + (b && +b !== +a ? " – " + fmtDate(b) : "") : ""; };
  const P = T.filter(t => t.peran === "Pengawas"), used = new Set<RabTrip>(), body: string[] = [];
  rrkRows = [["No", "Pengawas", "Tanggal", "Kampung pengawas", "Petugas", "Kampung petugas"]];
  const cellK = (t: RabTrip): string => t.kam.length ? esc(kam(t)) : `<span class="muted">—</span>`;
  P.forEach((p, i) => { const lk = rabLink(p), subs = lk ? T.filter(x => x.peran === "Pendata" && x.pml === lk) : []; subs.forEach(x => used.add(x));
    const n = Math.max(1, subs.length), head = `<td rowspan="${n}" class="num">${i + 1}</td><td rowspan="${n}"><b>${esc(nm(p))}</b>${tgl(p) ? `<div class="lsub">${esc(tgl(p))}</div>` : ""}</td><td rowspan="${n}">${cellK(p)}</td>`;
    if (!subs.length){ body.push(`<tr class="rrk-g">${head}<td colspan="2"><span class="muted">belum membawahi petugas</span></td></tr>`); rrkRows.push([String(i + 1), nm(p), tgl(p), kam(p), "", ""]); }
    subs.forEach((x, j) => { body.push(`<tr class="${j ? "" : "rrk-g"}">${j ? "" : head}<td>${esc(nm(x))}</td><td>${cellK(x)}</td></tr>`); rrkRows.push(j ? ["", "", "", "", nm(x), kam(x)] : [String(i + 1), nm(p), tgl(p), kam(p), nm(x), kam(x)]); }); });
  const lepas = T.filter(t => t.peran !== "Pengawas" && !used.has(t));
  lepas.forEach((x, j) => { body.push(`<tr class="${j ? "" : "rrk-g"}">${j ? "" : `<td rowspan="${lepas.length}"></td><td rowspan="${lepas.length}" colspan="2"><span class="muted">${P.length ? "Tanpa pengawas" : "—"}</span></td>`}<td>${esc(nm(x))}${x.peran !== "Pendata" ? ` <span class="muted">(${esc(x.peran)})</span>` : ""}</td><td>${cellK(x)}</td></tr>`);
    rrkRows.push(["", j ? "" : (P.length ? "Tanpa pengawas" : ""), "", "", nm(x), kam(x)]); });
  $("#rrkH").textContent = `Rekap petugas — ${RAB_DEF[sec].n}`;
  $("#rrkBody").innerHTML = T.length ? `<table class="ltbl tight rrk"><thead><tr><th>No</th><th>Pengawas</th><th>Kampung pengawas</th><th>Petugas</th><th>Kampung petugas</th></tr></thead><tbody>${body.join("")}</tbody></table>` : `<p class="muted">Belum ada perjalanan di bagian ini.</p>`;
  $("#rrkSum").textContent = `${P.length} pengawas · ${T.length - P.length} petugas · ${new Set(T.flatMap(t => t.kam)).size} kampung`;
  $<HTMLButtonElement>("#rrkCopy").disabled = !T.length;
  $<HTMLDialogElement>("#dRabRekap").showModal();
}
$("#rrkCopy").onclick = async () => {
  const tsv = rrkRows.map(r => r.join("\t")).join("\n"), html = `<table border="1" cellspacing="0" cellpadding="4">${rrkRows.map((r, i) => `<tr>${r.map(c => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join("")}</tr>`).join("")}</table>`;
  try{
    if (window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([tsv], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    else await navigator.clipboard.writeText(tsv);
  }catch(e){ const ta = document.createElement("textarea"); ta.value = tsv; ta.style.position = "fixed"; ta.style.opacity = "0"; $("#dRabRekap").appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
  const b = $<HTMLButtonElement>("#rrkCopy"); b.textContent = `✓ Disalin (${rrkRows.length - 1} baris)`; setTimeout(() => { b.textContent = "Salin"; }, 2200);   // toast tertutup lapisan pop up → tanda di tombol
};
$("#rrkOk").onclick = () => $<HTMLDialogElement>("#dRabRekap").close();
function rabSecKeySel(sec: RabSec, T: RabTrip[]): string {
  const ks = [...new Set(T.map(t => t.key))];
  return rabDetQ(sec, ks.length === 1 ? ks[0] : "", 'data-sk="1" aria-label="Detil POK semua perjalanan"', ks.length > 1);
}
function rabDetSel(sec: RabSec, cur: string, attr: "lf" | "tf"): string { return rabDetQ(sec, cur, `data-${attr}="key" aria-label="Detil POK"`); }
/** keterangan pasangan persis di kolom biaya: pendata → transport > 2 jt ditanggung pengawas; pengawas → jumlah pendata satu ST Terlampir */
function rabPairNote(doc: RabDoc, t: RabTrip): string {   // teks polos untuk tooltip
  if (t.peran === "Pendata"){ const p = rabPairPml(doc, t);
    if (!p){ const sib = t.pml ? doc.trips.filter(x => x !== t && x.peran === "Pendata" && x.c && x.pml === t.pml && rabSame(x, t)).length : 0; return sib ? `🔗 Satu ST Terlampir dengan ${sib} petugas lain di bawah pengawas yang sama (kampung & tanggal sama persis)` : ""; }
    const r = rabTripRec(doc, t), cut = Array.from({ length: MAXTR }, (_, i) => String(r["KetTransport_" + (i + 1)] || "")).some(k => /ditanggung pengawas/.test(k));
    const sib = doc.trips.filter(x => x !== t && x.peran === "Pendata" && x.c && x.pml === t.pml && rabSame(x, t)).length;
    return `🔗 Satu ST Terlampir dengan ${rabPegNama(p).split(",")[0] || "pengawas"}${sib ? ` dan ${sib} petugas lain di bawahnya` : ""} (kampung & tanggal sama persis)${cut ? " — transport mobil, lintasan & inap mobil ditanggung pengawas; petugas hanya uang harian + inap" : ""}`; }
  if (t.peran === "Pengawas"){ const n = doc.trips.filter(x => rabPairPml(doc, x) === t).length; return n ? `🔗 ST Terlampir · ${n} pendata sekampung & setanggal` : ""; }
  return "";
}
/** sel Biaya: hanya total + ikon "!" — rincian, catatan Terlampir, dan peringatan / error muncul saat mouse didekatkan; ikon merah bila ada error */
function rabBiayaHtml(doc: RabDoc, t: RabTrip, c: RabCost, err: string): string {
  const rinci = [c.tr ? "transport " + rupiah(c.tr) : "", c.uh ? "UH " + rupiah(c.uh) : "", c.inap ? "inap " + rupiah(c.inap) : "", c.hotel ? "hotel " + rupiah(c.hotel) : ""].filter(Boolean);
  const lines = [rinci.length ? "Rincian: " + rinci.join(" · ") : "Belum ada biaya", rabPairNote(doc, t), ...err.split("\n").filter(Boolean).map(m => /^✕/.test(m) ? m : "✕ " + m)].filter(Boolean);
  return `<b>${rupiah(c.jml)}</b> <span class="rab-i${err ? " err" : ""}" tabindex="0" role="img" aria-label="${err ? "Ada kesalahan — arahkan mouse untuk keterangan" : "Keterangan biaya"}" data-tip="${esc(lines.join("\n"))}" data-err="${esc(err)}">!</span>`;
}
const rabCostHtml = (c: RabCost): string => `<b>${rupiah(c.jml)}</b><div class="lsub">${[c.tr ? "transport " + rupiah(c.tr) : "", c.uh ? "UH " + rupiah(c.uh) : "", c.inap ? "inap " + rupiah(c.inap) : "", c.hotel ? "hotel " + rupiah(c.hotel) : ""].filter(Boolean).join("<br>") || "–"}</div>`;
/** bentrok jadwal: dengan surat tugas tersimpan, atau dengan perjalanan lain orang yang sama di RAB ini */
function rabTripWarn(doc: RabDoc, t: RabTrip): string {
  if (t.jenis === "Lokal"){ const M = kamByKey(), bad = t.kam.map(k => M[k]).filter((k): k is Kampung => !!k && !kamLokal(k)); if (bad.length) return `${RAB_DEF[t.sec].fix ? "Bagian ini khusus Lokal" : "Lokal tidak bisa dipilih"}: ${bad.map(k => title(k.kampung)).join(", ")} bukan kampung Lokal`; }
  /* petugas yang bentrok tanggal dengan surat tugas lain TIDAK diperingatkan saat menyusun RAB — pemeriksaannya dilakukan saat Jadikan Surat Tugas */
  void doc; return "";
}
function rabRekapHtml(doc: RabDoc): string {
  const M = detMap(), mine = rabNeed(doc), all = rabNeedAll(), tot = rabTotal(doc);
  const secRows = RAB_SECS.filter(s => rabSecsOf(doc).includes(s.id) || rabSecHas(doc, s.id)).map(s => { const n = s.trip ? doc.trips.filter(t => t.sec === s.id).length : doc.items.filter(l => l.sec === s.id).length, v = rabSecTot(doc, s.id);
    return `<tr><td><a href="#" data-rv="${s.id}">${esc(s.n)}</a></td><td class="num">${n || "–"}</td><td class="num">${v ? rupiah(v) : "–"}</td><td class="num muted">${tot && v ? Math.round(v / tot * 100) + "%" : ""}</td></tr>`; }).join("");
  const ks = Object.keys(mine).sort((a, b) => (M[a]?.a.mak || a).localeCompare(M[b]?.a.mak || b));
  const noKey = doc.items.filter(l => !l.key).length + doc.trips.filter(t => !t.key).length;
  const detRows = ks.map(k => { const d = M[k], v = mine[k], o = (all[k]?.v || 0) - v; if (!d) return `<tr><td colspan="6" class="bad">Detil ${esc(k)} tidak ada di POK ${esc(angYear)}</td></tr>`;
    const s = rabPagu(d) - v - o, rv = revDB.find(r => r.auto === "rab" && r.key === k);
    return `<tr><td>${esc(d.u)}<div class="lsub">${esc(d.a.mak)}</div></td><td>${esc(d.a.akun)} <span class="muted">${esc(d.a.nama)}</span></td><td class="num">${rupiah(rabPagu(d))}</td><td class="num">${rupiah(v)}${o ? `<div class="lsub">+ RAB lain ${rupiah(o)}</div>` : ""}</td>
      <td class="num"><b class="${s < 0 ? "bad" : ""}">${s < 0 ? "−" : ""}${rupiah(Math.abs(s))}</b></td><td>${s < 0 ? `<span class="tag warn">revisi ${esc((rv?.status || "Diajukan").toLowerCase())}</span>` : `<span class="tag ok">cukup</span>`}</td></tr>`; }).join("");
  const inRpd = (doc.rpdIn || []).reduce((s, r) => s + r.v, 0);
  return `<div class="rab-sh"><h3>Rekap RAB — ${esc(doc.nama)}</h3><span class="muted">${esc(doc.ro)} ${esc(roTitle(rabRoNama(doc.ro)))} · T.A. ${esc(angYear)}</span></div>
    <div class="rab-rk"><table class="ltbl"><thead><tr><th>Komponen</th><th class="num">Baris</th><th class="num">Jumlah (Rp)</th><th class="num">%</th></tr></thead><tbody>${secRows}</tbody>
      <tfoot><tr><td><b>Total RAB</b></td><td></td><td class="num"><b>${rupiah(tot)}</b></td><td></td></tr></tfoot></table></div>
    ${noKey ? `<div class="rpd-warn">⚠ ${noKey} baris belum dibebankan ke detil POK — tidak ikut cek pagu & RPD.</div>` : ""}
    <h3 style="margin:16px 0 6px;font-size:15px">Kebutuhan per detil POK</h3>
    <div class="tblwrap"><table class="ltbl"><thead><tr><th>Detil POK</th><th>Akun</th><th class="num">Pagu</th><th class="num">Kebutuhan RAB</th><th class="num">Sisa</th><th>Status</th></tr></thead><tbody>${detRows || `<tr><td colspan="6" class="muted">Belum ada baris yang dibebankan ke pagu.</td></tr>`}</tbody></table></div>
    <div class="actions" style="margin-top:12px;justify-content:flex-start;flex-wrap:wrap">
      <button type="button" class="btn pri" data-rxls>Ekspor Excel RAB</button>
      <button type="button" class="btn" data-rrpd title="Kebutuhan baris biaya masuk ke bulan pelaksanaan (bila diisi); perjalanan masuk ke bulan berangkat">${doc.rpdIn?.length ? "Perbarui isian RPD" : "Masukkan ke RPD"}</button>
      ${inRpd ? `<span class="muted" style="font-size:12.5px">Sudah di RPD: Rp ${rupiah(inRpd)}</span>` : ""}</div>`;
}
/** baris timeline: pengawas lalu pendata di bawahnya, lalu pelaksana lain */
function rabTimelineRows(doc: RabDoc): { nama: string; peran: string; trips: RabTrip[] }[] {
  const T = doc.trips.filter(t => t.pergi && (t.c || t.nama)), who = (t: RabTrip) => t.c || "n:" + t.nama, out: { nama: string; peran: string; trips: RabTrip[] }[] = [], done = new Set<string>();
  const add = (k: string, peran: string) => { if (done.has(k)) return; done.add(k); const ts = T.filter(t => who(t) === k).sort((a, b) => a.pergi.localeCompare(b.pergi)); if (ts.length) out.push({ nama: rabPegNama(ts[0]), peran, trips: ts }); };
  for (const p of T.filter(t => t.peran === "Pengawas")){ add(who(p), "Pengawas"); for (const d of T.filter(t => t.peran === "Pendata" && t.pml === rabLink(p))) add(who(d), "Pendata"); }
  for (const t of T) add(who(t), t.peran);
  return out;
}
function rabTimelineHtml(doc: RabDoc): string {
  const rows = rabTimelineRows(doc);
  if (!rows.length) return `<div class="rab-sh"><h3>Timeline Kegiatan</h3></div><p class="muted">Belum ada perjalanan bertanggal. Isi tanggal berangkat di tab Perjadin.</p>`;
  const all = rows.flatMap(r => r.trips), a0 = all.map(t => isoDate(t.pergi)!.getTime()), b0 = all.map(t => rabTripEnd(t)!.getTime());
  const start = new Date(Math.min(...a0)), nDay = Math.min(92, Math.round((Math.max(...b0) - start.getTime()) / 864e5) + 1);
  const days = Array.from({ length: nDay }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)), HR = ["Mg", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const di = (d: Date) => Math.round((d.getTime() - start.getTime()) / 864e5);
  const body = rows.map(r => { let html = "", col = 0; const ts = r.trips.filter(t => di(isoDate(t.pergi)!) < nDay);
    for (const t of ts){ const s = di(isoDate(t.pergi)!), e = Math.min(nDay - 1, di(rabTripEnd(t)!)); if (s < col) continue;
      if (s > col) html += `<td colspan="${s - col}"></td>`;
      const bad = new Set((rabPlanCheck(doc, t)?.bad || []).map(d => di(isoDate(d)!))), D = rabDays(t).slice(0, e - s + 1).map((ks, i) => ({ l: ks.map(rabKamNm).join(", ") || (i ? "" : rabKamTxt(t)) || RAB_DEF[t.sec].n, b: bad.has(s + i) }));
      for (let i = 0; i < D.length;){ let j = i + 1; while (j < D.length && D[j].l === D[i].l && D[j].b === D[i].b) j++;
        html += `<td colspan="${j - i}" class="tl-ev tl-${t.sec}${D[i].b ? " tl-bad" : ""}" title="${esc(RAB_DEF[t.sec].n + " · " + D[i].l + (D[i].b ? " · tidak sekampung dengan petugas" : ""))}">${esc(D[i].l)}</td>`; i = j; }
      col = e + 1; }
    if (col < nDay) html += `<td colspan="${nDay - col}"></td>`;
    return `<tr><th class="tl-nm ${r.peran === "Pendata" ? "tl-sub" : ""}">${esc(r.nama.split(",")[0])}<small>${esc(r.peran)}</small></th>${html}</tr>`; }).join("");
  const nBad = doc.trips.filter(t => rabPlanWarn(doc, t)).length, hasPml = doc.trips.some(t => t.peran === "Pendata" && t.pml);
  const mon: string[] = []; days.forEach((d, i) => { if (i === 0 || d.getDate() === 1) mon.push(`<th colspan="${Math.min(nDay - i, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1)}">${BULAN[d.getMonth()]} ${d.getFullYear()}</th>`); });
  return `<div class="rab-sh"><h3>Timeline Kegiatan</h3><span class="muted">${fmtDate(days[0])} – ${fmtDate(days[nDay - 1])} · ${rows.length} petugas · per kampung per hari</span>${hasPml ? `<span class="spacer"></span><button type="button" class="btn sm ${nBad ? "pri" : ""}" data-rpml="all">Sesuaikan jadwal pengawas</button>` : ""}</div>
    ${nBad ? `<div class="rpd-warn">⚠ ${nBad} jadwal pengawas belum sejalan dengan petugasnya (kotak bergaris merah = pengawas tidak sekampung dengan petugas pada tanggal itu).</div>` : ""}
    <div class="tl-leg">${RAB_SECS.filter(s => s.trip && doc.trips.some(t => t.sec === s.id)).map(s => `<span class="tl-ev tl-${s.id}">${esc(s.n.replace("Perjadin ", ""))}</span>`).join("")}</div>
    <div class="tblwrap"><table class="rab-tl"><thead><tr><th class="tl-nm"></th>${mon.join("")}</tr><tr><th class="tl-nm">Petugas</th>${days.map(d => `<th class="${d.getDay() === 0 ? "sun" : ""}">${HR[d.getDay()]}<br>${d.getDate()}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/* ---------- event ---------- */
let _rabT: ReturnType<typeof setTimeout> | undefined;
/** gambar ulang setelah event selesai, lalu kembalikan fokus ke kolom yang sama (baris & nama kolom) */
function rabLater(): void {
  clearTimeout(_rabT);
  _rabT = setTimeout(() => {
    if (calIsOpen()){ _rabT = setTimeout(rabLater, 250); return; }   // kalender terbuka → tunggu sampai ditutup (kolom tanggal jangan diganti)
    const a = document.activeElement as HTMLElement | null, row = a?.closest<HTMLElement>("[data-rl],[data-rt]"), f = a?.dataset.lf || a?.dataset.tf || (a?.classList.contains("dmy-t") ? "pergi" : "");
    const rk = row ? (row.dataset.rl ? `[data-rl="${row.dataset.rl}"]` : `[data-rt="${row.dataset.rt}"]`) : "";
    renderRab();
    if (rk && f){ const el = document.querySelector<HTMLInputElement>(`#rabBody ${rk} [data-lf="${f}"], #rabBody ${rk} [data-tf="${f}"]`); const t = el?._dmy || el; if (t){ t.focus(); if (t instanceof HTMLInputElement && t.type === "text") try{ t.setSelectionRange(t.value.length, t.value.length); }catch(e){} } }
  }, 0);
}
function rabNew(): void {
  const ro = $<HTMLSelectElement>("#rabRo").value; if (!ro) return toast("Pilih MAK / RO dulu sebelum membuat RAB.", "warn");
  if (!rabRoOk(ro)) return toast(rabMode === "dukman" ? `Belanja Dukman hanya untuk RO ${RO_DUKMAN}.` : `RO ${RO_DUKMAN} dibuat di menu Belanja Dukman.`, "warn");
  const nama = $("#rabNama").value.trim() || roTitle(rabRoNama(ro));
  const secs = RAB_SECS.map(s => s.id).filter(id => rabSecSel.has(id));
  if (!secs.length) return toast("Pilih minimal satu bagian RAB (mis. Belanja Bahan, Perjadin Pemutakhiran).", "warn");
  const d: RabDoc = { _id: newId(), nama, ro, bln: -1, blnTo: -1, uh: null, inap: null, dibuat: today(), items: [], trips: [], secs, ...($<HTMLSelectElement>("#rabJk").value === "rutin" ? { jk: "rutin" as const } : {}) };
  rabDB.push(d); rabCur = d._id; LS.set("st.rabCur", rabCur); rabView = secs[0]; rabSecSel = new Set(); $("#rabHead").dataset.new = ""; rabSave(); renderRab();
  toast(`RAB "${nama}" dibuat untuk ${ro}: ${secs.map(s0 => RAB_DEF[s0].n).join(", ")}.`, "ok");
}
$("#rabMake").onclick = rabNew;
$("#rabNewCancel").onclick = () => { $("#rabHead").dataset.new = ""; renderRab(); };
$("#rabDocs").addEventListener("click", e => {
  if (tg(e).closest<HTMLElement>("[data-rnew]")){ $("#rabHead").dataset.new = "1"; rabSecSel = new Set(); $("#rabNama").value = ""; $<HTMLSelectElement>("#rabRo").value = ""; renderRab(); $("#rabRoQ").value = ""; $("#rabRoQ").focus(); return; }
  const id = tg(e).closest<HTMLElement>("[data-rd]")?.dataset.rd; if (!id) return;
  rabCur = id; LS.set("st.rabCur", id); $("#rabHead").dataset.new = ""; renderRab();
});
$("#rabHead").addEventListener("change", e => {
  const doc = rabDoc(); if (!doc || $("#rabHead").dataset.new === "1") return;
  const id = tg(e).id;
  if (id === "rabNama"){ doc.nama = tg(e).value.trim() || doc.nama; }
  if (id === "rabJk"){ if (tg(e).value === "rutin"){
      const n = doc.trips.filter(t => t.pergi).length;
      if (n && !confirm(`BLN/TW/SUB: tanggal berangkat tidak diisi di RAB, tetapi saat Jadikan Surat Tugas.\nTanggal berangkat ${n} perjalanan di RAB ini akan dihapus. Lanjutkan?`)){ tg(e).value = ""; return; }
      doc.jk = "rutin"; for (const t of doc.trips){ t.pergi = ""; delete t.plan; } }
    else delete doc.jk; }
  if (id === "rabRo"){ const ro = tg(e).value; if (!ro){ tg(e).value = doc.ro; return; }
    const used = [...doc.items, ...doc.trips].filter(x => x.key).length;
    if (used && !confirm(`Ganti MAK/RO RAB ini ke ${ro}? ${used} baris yang sudah dibebankan ke detil POK ${doc.ro} akan dikosongkan bebannya (bisa dipilih ulang).`)){ tg(e).value = doc.ro; return; }
    doc.ro = ro; for (const x of [...doc.items, ...doc.trips]) x.key = ""; }
  rabSave(); renderRab();
});
$("#rabDel").onclick = () => {
  const doc = rabDoc(); if (!doc || !confirm(`Hapus RAB "${doc.nama}"?`)) return;
  if (doc.rpdIn?.length && confirm("Kurangi juga isian RPD yang dulu dimasukkan dari RAB ini?")) for (const r of doc.rpdIn){ const a = rpdOf(r.key); a[r.m] = Math.max(0, num(a[r.m]) - r.v); }
  rabDB = rabDB.filter(d => d !== doc); rabCur = null; rabSave(); renderRab(); toast("RAB dihapus. Permintaan revisi otomatis ikut diperbarui.");
};
$("#rabDup").onclick = () => {
  const doc = rabDoc(); if (!doc) return;
  const c: RabDoc = { ...clone(doc), _id: newId(), nama: doc.nama + " (salinan)", dibuat: today() }; delete c.rpdIn;
  c.items.forEach(l => l.id = newId()); c.trips.forEach(t => t.id = newId());
  rabDB.push(c); rabCur = c._id; LS.set("st.rabCur", rabCur); rabSave(); renderRab(); toast("Salinan RAB dibuat.");
};
$("#rabSecPick").addEventListener("click", e => { if (!tg(e).closest("[data-rsecall]")) return; rabSecAll = !rabSecAll; const neu = $("#rabHead").dataset.new === "1" || !rabDoc(); rabSecPickUI(rabDoc(), neu); });
$("#rabSecPick").addEventListener("change", e => { const id = tg(e).dataset.rsec as RabSec | undefined; if (!id) return; const on = tg(e).checked, doc = rabDoc();
  if ($("#rabHead").dataset.new === "1" || !doc){ on ? rabSecSel.add(id) : rabSecSel.delete(id); tg(e).closest("label")?.classList.toggle("on", on); return; }
  const cur = rabSecsOf(doc);
  if (!on){ if (rabSecHas(doc, id)){ tg(e).checked = true; return toast(`Bagian ${RAB_DEF[id].n} sudah berisi data — hapus barisnya dulu sebelum menghilangkan bagian ini.`, "warn"); }
    if (cur.length <= 1){ tg(e).checked = true; return toast("RAB minimal punya satu bagian.", "warn"); } doc.secs = cur.filter(x => x !== id); }
  else { doc.secs = [...cur, id]; rabView = id; }
  rabSave(); renderRab(); toast(on ? `Bagian ${RAB_DEF[id].n} ditambahkan.` : `Bagian ${RAB_DEF[id].n} dihilangkan.`);
});
/** MAK / RO diketik bebas: kode RO, kode MAK (angka), atau nama RO / akun / detil (huruf) → RO */
function rabRoResolve(text: string): string {
  const q = acNorm(text).trim(); if (!q) return "";
  const ros = rabRos(), code = q.split(/\s+/)[0];
  const exact = ros.find(([k]) => acNorm(k) === code) || ros.find(([k]) => code.startsWith(acNorm(k) + "."));
  if (exact) return exact[0];
  const hits = acSource("rabro", text); return hits.length === 1 || (hits.length && acNorm(hits[0].v).startsWith(q)) ? hits[0].key || "" : "";
}
$("#rabRoQ").addEventListener("change", () => {
  const sel = $<HTMLSelectElement>("#rabRo"), q = $("#rabRoQ").value, ro = $("#rabRoQ").dataset.key && q.startsWith($("#rabRoQ").dataset.key || "") ? $("#rabRoQ").dataset.key! : rabRoResolve(q);
  if (!q.trim()) return;
  if (!ro){ toast(`MAK / RO "${q}" tidak ditemukan di POK ${angYear} — ketik kode (mis. 2902.BMA.006) atau nama akun, lalu pilih dari daftar.`, "warn"); return; }
  if (sel.value !== ro){ sel.value = ro; sel.dispatchEvent(new Event("change", { bubbles: true })); }
  $("#rabRoQ").value = `${ro} ${roTitle(rabRoNama(ro))}`;
});
$("#rabRo").addEventListener("change", () => { if ($("#rabHead").dataset.new === "1" || !rabDoc()){ rabSecAll = false; rabSecSel = new Set(); rabSecPickUI(rabDoc(), true); } });
$("#rabTabs").addEventListener("click", e => { if (tg(e).closest("[data-rsecadd]")){ rabSecOpen = !rabSecOpen; renderRab(); return; } });
$("#rabTabs").addEventListener("click", e => { const v = tg(e).closest<HTMLElement>("[data-rv]")?.dataset.rv; if (!v) return; rabView = v; LS.set("st.rabView", v); renderRab(); });
$("#rabPagu").addEventListener("click", e => { if (tg(e).closest("[data-rgo]")){ e.preventDefault(); show("revisi"); } });
/** baris yang sedang diubah */
const rabLineOf = (doc: RabDoc, el: HTMLElement): RabLine | undefined => { const id = el.closest<HTMLElement>("[data-rl]")?.dataset.rl; return doc.items.find(l => l.id === id); };
const rabTripOf = (doc: RabDoc, el: HTMLElement): RabTrip | undefined => { const id = el.closest<HTMLElement>("[data-rt]")?.dataset.rt; return doc.trips.find(t => t.id === id); };
function rabAddTrip(doc: RabDoc, sec: RabSec, peran: RabPeran): void {
  const def = RAB_DEF[sec], same = doc.trips.filter(t => t.sec === sec), last = same[same.length - 1], dets = rabDetils(doc, sec);
  const pml = peran === "Pendata" ? rabLink([...same].reverse().find(t => t.peran === "Pengawas") || ({ c: "" } as RabTrip)) : "";
  doc.trips.push({ id: newId(), sec, peran, c: "", nama: "", pml, kam: [], kamBad: [], jenis: def.fix || last?.jenis || def.jenis || "Lokal", pergi: last?.pergi || "", hari: last?.hari || (def.jenis === "Lokal" ? 1 : 3), hotel: 0, hotelTarif: 0, tr: 0,
    key: last?.key || rabGuessKey(dets, def.n + " " + (def.jenis === "Lokal" ? "transport lokal" : "perjalanan")), ket: "" });
}
/* rute perjalanan: geser urutan kampung, buka panel lintasan, tambah / hapus lintasan, kembali ke otomatis */
$("#rabBody").addEventListener("click", e => {
  const doc = rabDoc(), b = tg(e).closest<HTMLElement>("[data-kmv],[data-rtog],[data-rauto],[data-lgadd],[data-lgx],[data-lgmv]"); if (!doc || !b) return;
  const t = rabTripOf(doc, b); if (!t) return; e.stopPropagation(); const d = b.dataset;
  if (d.rtog != null){ rabRuteOpen.has(t.id) ? rabRuteOpen.delete(t.id) : rabRuteOpen.add(t.id); renderRabBody(doc); return; }
  if (d.kmv != null){ const i = Number(d.ki), j = i + Number(d.kmv); if (j < 0 || j >= t.kam.length) return;
    const old = t.rute, oldKam = t.kam.slice(); [t.kam[i], t.kam[j]] = [t.kam[j], t.kam[i]]; delete t.plan; delete t.legOrd;
    if (old){ t.rute = rabKeepLegs(doc, t, old, oldKam); toast("Urutan kampung ditukar — lintasan disusun ulang, nominal yang disunting ikut kampungnya.", "info"); } }
  else if (d.lgmv != null){   // tukar posisi dua lintasan: baris (keterangan + harga) ikut pindah utuh DAN urutan kampung tujuan di atas ikut mengikuti urutan baru
    const i = Number(d.li), j = i + Number(d.lgmv), cur = t.rute || rabLegs(doc, t).slice(); if (j < 0 || j >= cur.length) return;
    const sw = cur.slice(); [sw[i], sw[j]] = [sw[j], sw[i]]; const nk = rabKamFromLegs(t, sw);
    if (nk && nk.join("|") !== t.kam.join("|")){ const old = t.rute, oldKam = t.kam.slice(); t.kam = nk; delete t.plan; delete t.legOrd;
      if (old) t.rute = rabKeepLegs(doc, t, cur, oldKam);   // lintasan yang disunting: nominal suntingan ikut kampungnya
      toast("Urutan kampung tujuan ikut berubah mengikuti urutan lintasan.", "info"); }
    else if (t.rute) t.rute = sw; else t.legOrd = sw.map(x => x[0]);   // tukar tanpa efek ke rute (mis. dengan baris inap): hanya posisi baris
    rabRuteOpen.add(t.id); }
  else if (d.rauto != null){ delete t.rute; delete t.legOrd; }
  else if (d.lgadd != null){ t.rute ||= rabAutoLegs(doc, t); t.rute.push(["", 0]); rabRuteOpen.add(t.id); }
  else if (d.lgx != null){ t.rute ||= rabAutoLegs(doc, t); t.rute.splice(Number(d.lgx), 1); }
  rabSave(); renderRab();
  if (d.lgadd != null) document.querySelector<HTMLInputElement>(`#rabBody tr.rt2[data-rt="${t.id}"] .rt-leg:last-of-type [data-lg="k"]`)?.focus();
}, true);
$("#rabBody").addEventListener("click", e => {
  const doc = rabDoc(); if (!doc) return; const t0 = tg(e), sec = rabView as RabSec, def = RAB_DEF[sec];
  const rv = t0.closest<HTMLElement>("[data-rv]")?.dataset.rv; if (rv){ e.preventDefault(); rabView = rv; renderRab(); return; }
  if (t0.closest("[data-rgo]")){ show("revisi"); return; }
  if (t0.closest("[data-rxls]")) return rabXlsx(doc);
  if (t0.closest("[data-rrpd]")) return rabToRpd(doc);
  { const st = t0.closest<HTMLElement>("[data-rst]"); if (st) return rabStAuto(doc, st.dataset.rst ? [st.dataset.rst as RabSec] : []); }
  const pm = t0.closest<HTMLElement>("[data-rpml]");
  if (pm){ const all = pm.dataset.rpml === "all", n = rabPlanApply(doc, all ? undefined : sec), left = doc.trips.filter(t => (all || t.sec === sec) && rabPlanWarn(doc, t)).length;
    if (n){ rabSave(); renderRab(); }
    toast(n ? `${n} jadwal pengawas disesuaikan dengan petugasnya${left ? ` — ${left} pengawas tetap tidak sempat mendampingi semua petugas` : ""}.` : doc.trips.some(t => (all || t.sec === sec) && t.peran === "Pendata" && t.pml && t.pergi && t.kam.length) ? "Jadwal pengawas sudah sesuai dengan petugasnya." : "Belum ada petugas bertanggal & berkampung yang dibawahi pengawas.", n ? "ok" : "info"); return; }
  const pre = t0.closest<HTMLElement>("[data-rpre]")?.dataset.rpre;
  if (pre != null && def){ const [u, s, peran] = (RAB_PRESET[sec] || [])[+pre]; const nOrg = peran ? new Set(doc.trips.filter(t => t.peran === peran && (t.c || t.nama)).map(t => t.c || t.nama)).size : 0;
    doc.items.push({ id: newId(), sec, uraian: u, org: 1, vol: nOrg || 1, sat: s, harga: 0, key: sec === "modal" ? doc.items.find(x => x.sec === "modal" && x.key)?.key || rabGuessKey(rabDetils(doc, sec), u) : rabGuessKey(rabDetils(doc, sec), u), ...(sec === "lembur" ? { nama: "" } : {}), ...(sec === "modal" ? { ppn: RAB_PPN, pph: 1.5 } : {}) }); rabSave(); renderRab();
    if (nOrg) toast(`Volume ${nOrg} ${s} = jumlah ${peran!.toLowerCase()} di Perjadin RAB ini — sesuaikan bila perlu, lalu isi harga.`); return; }
  if (t0.closest("[data-rrekap]") && def){ rabRekapPetugas(doc, sec); return; }
  const add = t0.closest<HTMLElement>("[data-radd]");
  if (add && def){ if (def.trip) rabAddTrip(doc, sec, (add.dataset.radd || def.peran[0]) as RabPeran);
    else doc.items.push(sec === "modal" ? { id: newId(), sec, uraian: "", org: 1, vol: 1, sat: "Unit", harga: 0, ppn: RAB_PPN, pph: 1.5, key: doc.items.find(x => x.sec === "modal" && x.key)?.key || rabGuessKey(rabDetils(doc, sec), "") } : sec === "lembur" ? { id: newId(), sec, nama: "", uraian: "Uang lembur", org: 1, vol: 1, sat: "Jam", harga: 0, key: rabDetils(doc, sec)[0]?.key || "" } : { id: newId(), sec, uraian: "", org: 1, vol: 1, sat: "", harga: 0, key: rabGuessKey(rabDetils(doc, sec), "") });
    rabSave(); renderRab(); const rows = $$(`#rabBody tbody tr${def.trip ? ".rt1" : ""}`); rows[rows.length - 1]?.querySelector<HTMLInputElement>(def.trip ? '[data-tf="nama"]' : sec === "lembur" ? '[data-lf="nama"]' : '[data-lf="uraian"]')?.focus(); return; }
  if (t0.closest("[data-rdel]")){ const l = rabLineOf(doc, t0), t = rabTripOf(doc, t0);
    if (l) doc.items = doc.items.filter(x => x !== l);
    if (t){ doc.trips = doc.trips.filter(x => x !== t); if (t.peran === "Pengawas" && rabLink(t)) for (const x of doc.trips) if (x.pml === rabLink(t)) x.pml = ""; }
    rabSave(); renderRab(); return; }
  if (t0.closest("[data-rkey]") && def){ const dets = rabDetils(doc, sec); if (!dets.length) return toast("Tidak ada detil POK yang bisa dipilih untuk bagian ini.", "warn");
    const cur = doc.trips.find(t => t.sec === sec && t.key)?.key || dets[0].key, list = dets.map((d, i) => `${i + 1}. ${d.u} (${d.a.akun})`).join("\n");
    const v = prompt(`Bebankan semua perjalanan ${def.n} ke detil nomor:\n\n${list}`, String(dets.findIndex(d => d.key === cur) + 1)); const d = dets[(parseInt(v || "", 10) || 0) - 1]; if (!d) return;
    for (const t of doc.trips) if (t.sec === sec) t.key = d.key; rabSave(); renderRab(); toast(`Semua perjalanan dibebankan ke ${d.u}.`); }
});
$("#rabBody").addEventListener("input", e => {
  const doc = rabDoc(); if (!doc) return; const el = tg(e);
  if (el.id === "rabUh" || el.id === "rabInap"){ const v = el.value === "" ? null : num(el.value); if (el.id === "rabUh") doc.uh = v; else doc.inap = v; rabSave(); rabPatch(doc); return; }
  const l = rabLineOf(doc, el), lf = el.dataset.lf;
  if (l && lf && lf !== "key" && lf !== "satSel"){ if (lf === "uraian" || lf === "sat" || lf === "nama") l[lf] = el.value; else if (lf === "org" || lf === "vol" || lf === "harga") l[lf] = num(el.value); rabSave(); rabPatch(doc); if (RAB_PAJAK_SEC.includes(l.sec)) rabPajakPatch(l); return; }
  const t = rabTripOf(doc, el), tf = el.dataset.tf;
  if (t && el.dataset.lg){   // lintasan / biaya transport disunting → rute perjalanan ini jadi versi sendiri
    const first = !t.rute; t.rute ||= rabAutoLegs(doc, t); const row = t.rute[Number(el.dataset.li)]; if (!row) return;
    if (el.dataset.lg === "k") row[0] = el.value; else row[1] = num(el.value);
    rabSave(); rabPatch(doc); if (first) toast("Lintasan disunting — tidak lagi dihitung otomatis dari SK untuk perjalanan ini (klik ↺ untuk kembali).", "info"); return; }
  if (t && (tf === "hari" || tf === "hotel" || tf === "hotelTarif" || tf === "tr" || tf === "inapNom")){ t[tf] = num(el.value);
    if (tf === "hari") delete t.legOrd;
    if (tf === "hari" && t.rute){ delete t.rute; toast("Lama hari berubah — lintasan dihitung ulang dari SK Transport.", "info"); rabSave(); rabLater(); return; }
    rabSave(); rabPatch(doc); }
});
$("#rabBody").addEventListener("change", e => {
  const doc = rabDoc(); if (!doc) return; const el = tg(e);
  /* detil POK dari kolom pencarian: kunci dari pilihan daftar; teks yang tidak cocok → dikembalikan */
  const dq = el.dataset.ac === "rabdet" ? rabDetResolve(el, (el.dataset.dsec || rabView) as RabSec) : undefined;
  if (dq === null){ toast("Detil POK tidak ditemukan — ketik lalu pilih dari daftar.", "warn"); renderRab(); return; }
  const l = rabLineOf(doc, el); if (l && el.dataset.lf === "key"){ l.key = dq ?? el.value; rabSave(); renderRab(); return; }
  if (l && (el.dataset.lf === "pph" || el.dataset.lf === "ppn")){ l[el.dataset.lf] = num(el.value); rabSave(); renderRab(); return; }
  if (el.dataset.skl){ const sec = rabView as RabSec, k = dq ?? el.value; for (const x of doc.items) if (x.sec === sec) x.key = k; rabSave(); renderRab(); return; }
  if (el.dataset.sk){ const sec = rabView as RabSec, k = dq ?? el.value; for (const t of doc.trips) if (t.sec === sec) t.key = k; rabSave(); renderRab(); return; }
  if (el.dataset.sbm != null){ const sec = rabView as RabSec; if (RAB_DEF[sec]){ rabBlnOpen = sec; rabToggleMon(doc, sec, +el.dataset.sbm, (el as HTMLInputElement).checked); rabSave(); renderRab(); } return; }
  if (el.dataset.rutin){ const sec = el.dataset.rutin as RabSec, v = Math.floor(num(el.value)); (doc.rutin ||= {})[sec] = v >= 1 ? v : 1; rabSave(); renderRab(); return; }
  if (el.dataset.sb){ const sec = rabView as RabSec; rabBlnOpen = sec; if (RAB_DEF[sec]){ rabSetSecBln(doc, sec, el.dataset.sb as "bln" | "blnTo", +el.value); rabSave(); renderRab(); } return; }
  if (l && el.dataset.lf === "satSel"){ if (el.value === "__x"){ l.satX = true; if (RAB_SAT.includes(l.sat)) l.sat = ""; } else { delete l.satX; l.sat = el.value; }
    rabSave(); renderRab(); if (l.satX) document.querySelector<HTMLInputElement>(`#rabBody tr[data-rl="${l.id}"] .rab-satx`)?.focus(); return; }
  { const k2 = el.closest<HTMLElement>("[data-kpick2]"), tp = k2 ? rabTripOf(doc, el) : undefined;
    if (tp && k2){ const k = k2.dataset.kpick2 || "", on = (el as HTMLInputElement).checked, pool = [...k2.parentElement!.querySelectorAll<HTMLElement>("[data-kpick2]")].map(x => x.dataset.kpick2 || "");
      const set = new Set(tp.kam); on ? set.add(k) : set.delete(k); tp.kam = pool.filter(x => set.has(x)); tp.kamBad = [];
      delete tp.rute; delete tp.legOrd; delete tp.plan; rabSetJenis(tp); rabSave(); renderRab(); return; } }
  { const kp = el.closest<HTMLElement>("[data-kpick]"); const tp = kp ? rabTripOf(doc, el) : undefined; if (tp && kp){ rabPickToggle(doc, tp, kp.dataset.kpick || "", (el as HTMLInputElement).checked); return; } }
  const t = rabTripOf(doc, el), tf = el.dataset.tf; if (!t || !tf) return;
  const lk0 = t.peran === "Pengawas" ? rabLink(t) : "";
  if (tf === "peran"){ t.peran = el.value as RabPeran; if (t.peran !== "Pendata") t.pml = ""; }
  else if (tf === "nama" && t.sec === "luar" && (rabRencanaOf(el.value) === "Pengawas" || (resolvePeg(el.value) && isMitra(pegMap()[resolvePeg(el.value)!])))){
    toast(rabRencanaOf(el.value) ? "Perjadin Luar Kota tidak punya pengawas — pilih pegawai atau RencanaPetugas." : "Perjadin Luar Kota hanya untuk pegawai (bukan mitra) — pilih pegawai.", "err"); t.c = ""; t.nama = ""; delete t.rencana; }
  else if (tf === "nama" && rabRencanaOf(el.value)){ const rc = rabRencanaOf(el.value)!, keep = t.rencana === rc && !t.c && acNorm(t.nama).replace(/\s+/g, "") === acNorm(el.value).replace(/\s+/g, ""); t.c = ""; t.rencana = rc; if (!keep) t.nama = rabRencanaNama(doc, t, rc, el.value); }
  else if (tf === "nama"){ delete t.rencana; const c = resolvePeg(el.value); t.c = c || ""; t.nama = c ? "" : el.value.trim(); if (el.value.trim() && !c) toast(`"${el.value.trim()}" tidak ada di Pegawai & Mitra — tetap dihitung, tetapi tidak bisa dijadikan surat tugas.`, "warn"); }
  else if (tf === "pml") t.pml = el.value;
  else if (tf === "kam"){ const p = parseKampungList(el.value), kf = rabKamFilter(t), bad = kf ? p.found.filter(k => kamLokal(k) !== (kf === "lokal")) : [];
    if (bad.length){ toast(`${bad.map(k => title(k.kampung)).join(", ")} ${kf === "lokal" ? "bukan kampung berlabel Lokal — Perjadin Lokal hanya untuk kampung Lokal" : "berlabel Lokal — tidak boleh dipilih di Perjadin Remote"}.`, "err"); p.found = p.found.filter(k => !bad.includes(k)); }
    t.kam = p.found.map(kKey); t.kamBad = p.unknown; delete t.plan; delete t.legOrd; const j0 = t.jenis;
    if (t.rute){ delete t.rute; toast("Kampung berubah — lintasan dihitung ulang dari SK Transport.", "info"); }
    rabSetJenis(t); if (t.jenis !== j0) toast(`Jenis otomatis menjadi ${t.jenis} mengikuti label kampung di SK Transport.`, "info"); }
  else if (tf === "jenis"){ if (!rabJenisFree(t.sec)) return; t.jenis = el.value === JEN_TU ? JEN_TU : (rabAutoJenis(t) || "Lokal"); rabSetJenis(t); delete t.rute; }
  else if (tf === "pergi") t.pergi = el.value;
  else if (tf === "key") t.key = el.value;
  else return;
  /* pengawas berganti orang / rencana / peran → petugas yang dibawahinya ikut tautan baru (atau lepas bila bukan pengawas lagi) */
  if (lk0 && lk0 !== (t.peran === "Pengawas" ? rabLink(t) : "")){ const lk1 = t.peran === "Pengawas" ? rabLink(t) : "";
    if (!doc.trips.some(x => x !== t && x.peran === "Pengawas" && rabLink(x) === lk0)) for (const x of doc.trips) if (x.pml === lk0) x.pml = lk1; }
  rabSave(); if (tf === "nama" || tf === "peran") renderRab(); else rabLater();
});
$("#rabBody").addEventListener("click", e => {
  if (!tg(e).closest("[data-sbauto]")) return; const doc = rabDoc(); if (!doc || !RAB_DEF[rabView as RabSec]) return;
  if (doc.blnSec) delete doc.blnSec[rabView as RabSec]; rabSave(); renderRab(); toast("Bulan bagian ini kembali otomatis.", "ok");
});
/** simpan RAB sekarang: tulis ke server lalu tunggu konfirmasinya (perubahan juga tersimpan otomatis tiap kali mengisi) */
async function rabSaveNow(): Promise<void> {
  const doc = rabDoc(); if (!doc) return;
  if (!canWrite(rabMode === "dukman" ? "dukman" : "rab")) return toast("Anda tidak punya hak mengubah RAB.", "warn");
  const b = $<HTMLButtonElement>("#rabSave"), info = $("#rabSaveInfo"), lbl = b.textContent || "Simpan RAB";
  rabSave(); b.disabled = true; b.textContent = "Menyimpan…"; info.textContent = "";
  const ok = await Remote.idle();
  b.disabled = false; b.textContent = lbl; info.dataset.d = doc._id;
  info.textContent = ok ? `✓ Tersimpan ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · Rp ${rupiah(rabTotal(doc))}` : "✗ Belum tersimpan — server tidak terjangkau";
  info.className = "muted " + (ok ? "ok" : "bad");
  const nC = [...rabClashAll(doc).values()].filter(m => m.length).length;
  if (ok && nC) toast(`${rabModeNm()} "${doc.nama}" tersimpan, tetapi ${nC} perjalanan masih BENTROK (kampung & tanggal / surat tugas lain) — perbaiki sebelum membuat surat tugas.`, "err");
  else toast(ok ? `${rabModeNm()} "${doc.nama}" tersimpan di server.` : "Belum tersimpan — server tidak terjangkau; akan dicoba lagi otomatis.", ok ? "ok" : "err");
}
$("#rabSave").addEventListener("click", () => void rabSaveNow());
/* tooltip ikon "!" di sel Biaya: muncul saat mouse / fokus mendekat, ditempel di lapisan atas halaman supaya tidak terpotong tabel */
let rabTipEl: HTMLDivElement | null = null;
function rabTipHide(): void { rabTipEl?.remove(); rabTipEl = null; }
function rabTipShow(i: HTMLElement): void {
  rabTipHide(); const lines = (i.dataset.tip || "").split("\n").filter(Boolean); if (!lines.length) return;
  const d = document.createElement("div"); d.id = "rabTip"; d.setAttribute("role", "tooltip"); d.innerHTML = lines.map(l => `<div class="${l.startsWith("✕") ? "e" : ""}">${esc(l)}</div>`).join(""); topHost().appendChild(d); rabTipEl = d;
  const r = i.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight, vw = document.documentElement.clientWidth;
  d.style.left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8) + "px"; d.style.top = (r.top - h - 8 >= 8 ? r.top - h - 8 : r.bottom + 8) + "px";
}
$("#rabBody").addEventListener("mouseover", e => { const i = tg(e).closest<HTMLElement>(".rab-i"); if (i) rabTipShow(i); });
$("#rabBody").addEventListener("mouseout", e => { if (tg(e).closest(".rab-i")) rabTipHide(); });
$("#rabBody").addEventListener("focusin", e => { const i = tg(e).closest<HTMLElement>(".rab-i"); if (i) rabTipShow(i); });
$("#rabBody").addEventListener("focusout", () => rabTipHide());
addEventListener("scroll", rabTipHide, true);
/** perbarui angka (biaya, total, ringkasan) tanpa menggambar ulang kolom isian */
function rabPatch(doc: RabDoc): void {
  for (const l of doc.items){ const c = document.querySelector(`#rabBody tr[data-rl="${l.id}"] [data-o="jml"]`); if (c) c.innerHTML = `<b>${rupiah(rabLineTot(l))}</b>`; }
  for (const t of doc.trips){ const c = document.querySelector(`#rabBody tr[data-rt="${t.id}"] [data-o="biaya"]`); if (c) c.innerHTML = rabBiayaHtml(doc, t, rabTripCost(doc, t), c.querySelector<HTMLElement>(".rab-i")?.dataset.err || ""); }
  const s = RAB_DEF[rabView as RabSec], ft = document.querySelector('#rabBody tfoot [data-o="tot"]'); if (s && ft) ft.innerHTML = `<b>${rupiah(rabSecBase(doc, s.id))}</b>`;
  { const rt = document.querySelector("#rabBody .rab-rutin"); if (s && rt) rt.outerHTML = rabRutinHtml(doc, s.id); }
  clearTimeout(_rabPT); _rabPT = setTimeout(() => { if (!document.activeElement?.closest("#rabBody")) rabLater(); else { const cek = document.querySelector("#rabBody .rab-cek"); if (cek && s){ const keys = s.trip ? doc.trips.filter(t => t.sec === s.id).map(t => t.key) : doc.items.filter(l => l.sec === s.id).map(l => l.key); cek.outerHTML = rabPaguHtml(doc, keys) || "<div class=\"rab-cek\"></div>"; } } }, 400);
}
let _rabPT: ReturnType<typeof setTimeout> | undefined;
/* fokus pindah ke kalender (di luar #rabBody) bukan berarti selesai mengisi: menggambar ulang di sini mengganti kolom tanggal, sehingga tanggal yang dipilih hilang */
$("#rabBody").addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement?.closest("#rabBody") && !calIsOpen() && document.querySelector("#v-rab.on")) renderRab(); }, 150));

/* ---------- RAB → RPD ---------- */
function rabToRpd(doc: RabDoc): void {
  const add: Record<string, { key: string; m: number; v: number }> = {}, skip: string[] = [];
  let noBln = 0;   // isian yang belum punya bulan (RAB tanpa bulan pelaksanaan & perjalanan tanpa tanggal berangkat)
  const put = (key: string, m: number, v: number) => { if (!key || !v) return; if (!(m >= 0)){ noBln++; return; } if (rpdLockM(m)){ if (!skip.includes(BULAN[m])) skip.push(BULAN[m]); return; } const x = add[key + "|" + m] ||= { key, m, v: 0 }; x.v += v; };
  for (const l of doc.items){ const ms = rabSecMonths(doc, l.sec); if (!ms.length){ if (l.key && rabLineTot(l)) noBln++; continue; } const parts = rabSplit(rabLineTot(l), ms.length); ms.forEach((m, i) => put(l.key, m, parts[i])); }
  if (doc.jk === "rutin"){   // BLN/TW/SUB: Total Anggaran (× rutinan) tiap detil dibagi rata ke bulan terpilih bagian itu
    const by = new Map<string, { sec: RabSec; key: string; v: number }>();
    for (const t of doc.trips){ if (!t.key) continue; const k = t.sec + "#" + t.key, x = by.get(k) || by.set(k, { sec: t.sec, key: t.key, v: 0 }).get(k)!; x.v += rabTripCost(doc, t).jml * rabMul(doc, t.sec); }
    for (const x of by.values()){ const ms = rabSecMonths(doc, x.sec); if (!ms.length){ if (x.v) noBln++; continue; } const parts = rabSplit(x.v, ms.length); ms.forEach((m, i) => put(x.key, m, parts[i])); }
  } else for (const t of doc.trips){ const a = isoDate(t.pergi), m = rabSecMonths(doc, t.sec)[0];   // SEMESTER/TAHUNAN: satu bulan pelaksanaan bagian; belum dipilih → bulan berangkat
    put(t.key, m >= 0 ? m : a && String(a.getFullYear()) === angYear ? a.getMonth() : -1, rabTripCost(doc, t).jml); }
  const noBlnTxt = noBln ? `${noBln} isian belum punya bulan (bagian tanpa bulan pelaksanaan) — pilih Bulan Mulai di dasar bagian itu, atau isi tanggal berangkat perjalanan` : "";
  const list = Object.values(add); if (!list.length) return toast(noBln ? noBlnTxt + "." : skip.length ? `RPD ${skip.join(", ")} terkunci (triwulan lewat / TUP sudah difinalisasi).` : "Belum ada kebutuhan yang dibebankan ke detil POK.", "warn");
  const tot = list.reduce((s, x) => s + x.v, 0), months = [...new Set(list.map(x => BULAN[x.m]))].join(", ");
  if (!confirm(`Masukkan kebutuhan RAB "${doc.nama}" ke RPD ${angYear}?\n\n${list.length} isian · Rp ${rupiah(tot)} · bulan ${months}${doc.rpdIn?.length ? "\n\nIsian RPD dari RAB ini sebelumnya akan diganti (tidak dobel)." : ""}${skip.length ? `\n\nDilewati (RPD terkunci): ${skip.join(", ")}` : ""}${noBln ? `\n\nDilewati: ${noBlnTxt}.` : ""}`)) return;
  for (const r of doc.rpdIn || []){ const a = rpdOf(r.key); a[r.m] = Math.max(0, num(a[r.m]) - r.v); }
  for (const r of list){ const a = rpdOf(r.key); a[r.m] = num(a[r.m]) + r.v; }
  doc.rpdIn = list; rabSave(); renderRab(); toast(`RAB masuk ke RPD: Rp ${rupiah(tot)} (${months}).`, "ok");
}

/* ---------- RAB → Surat Tugas (otomatis, tanpa pop up) ---------- */
/** judul kegiatan surat tugas bersih: buang penanda klasifikasi "Remote" / "Lokal" — "(Remote)", "[Lokal]", "- Remote", "Lokal —", kata lepas —
    lalu rapikan spasi & tanda baca sisa; judul POK / nama RO tidak lewat sini */
function rabCleanTitle(s: string): string {
  return String(s || "")
    .replace(/[(\[]\s*(?:remote|lokal)\s*[)\]]/gi, " ")
    .replace(/\b(?:remote|lokal)\b/gi, " ")
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/(?:\s*[-–—:,;]\s*){2,}/g, " — ")
    .replace(/^[\s\-–—:,;.]+|[\s\-–—:,;]+$/g, "")
    .replace(/\s{2,}/g, " ").trim();
}
/** baris Surat Tugas dari perjalanan RAB. Petugas yang bagian, kampung (himpunan), tanggal berangkat & lama harinya sama persis
    → satu ST Terlampir (Pelaksana kosong = Terlampir, semua petugas — pengawas lebih dulu — di lampiran); sisanya satu surat per orang.
    Opsi "per tim" menambah pendata ke pengawasnya (kolom Pengawas) walau kampung / tanggalnya berbeda. */
function rabStRows(doc: RabDoc, use: RabTrip[], tim = false): StRecord[] {
  const fmt = (iso: string) => { const d = isoDate(iso); return d ? fmtDate(d) : ""; }, end = (t: RabTrip) => { const d = rabTripEnd(t); return d ? fmtDate(d) : ""; };
  const maksud = (sec: RabSec): string => rabCleanTitle(`${RAB_DEF[sec].n.replace("Perjadin ", "")} — ${doc.nama}`) || rabCleanTitle(doc.nama);
  const one = (t: RabTrip): StRecord => ({ peg: pegMap()[t.c]?.nama || "", ang: [], angBad: [], kam: t.kam.slice(), kamBad: t.kamBad.slice(), pp: true, pergi: fmt(t.pergi), pulang: end(t), jenis: t.jenis, maksud: maksud(t.sec) });
  const T = use.filter(t => t.c), by = new Map<string, RabTrip[]>();
  for (const t of T){ const k = t.pergi && t.kam.length ? [t.sec, rabKamKey(t), t.pergi, Math.max(1, num(t.hari) || 1)].join("#") : "~" + t.id; (by.get(k) || by.set(k, []).get(k)!).push(t); }
  /* satu kelompok = satu surat; satu orang sekali per kelompok, pengawas di depan */
  const G: RabTrip[][] = [...by.values()].map(g => g.filter((t, i) => g.findIndex(x => x.c === t.c) === i).sort((a, b) => +(b.peran === "Pengawas") - +(a.peran === "Pengawas")));
  if (tim) for (const p of T.filter(t => t.peran === "Pengawas")){
    const gp = G.find(g => g.some(x => x.c === p.c)); if (!gp) continue;
    for (const t of T){ if (t.peran !== "Pendata" || t.pml !== p.c || t.sec !== p.sec || gp.some(x => x.c === t.c)) continue;
      const gi = G.findIndex(g => g.length === 1 && g[0] === t); if (gi < 0) continue;   // pendata yang sudah berkelompok dengan orang lain tidak dipindah
      G.splice(gi, 1); gp.push(t); }
  }
  return G.map((g): StRecord => {
    if (g.length === 1) return one(g[0]);
    const st = g.map(x => x.pergi).filter(Boolean).sort(), en = g.map(x => rabTripEnd(x)).filter((d): d is Date => !!d).sort((a, b) => +a - +b);
    return { peg: "", ang: g.map(x => x.c), angBad: [], kam: [...new Set(g.flatMap(x => x.kam))], kamBad: [...new Set(g.flatMap(x => x.kamBad))], pp: true,
      pergi: st[0] ? fmt(st[0]) : "", pulang: en.length ? fmtDate(en[en.length - 1]) : "", jenis: g.every(x => x.jenis === g[0].jenis) ? g[0].jenis : "Remote", maksud: maksud(g[0].sec) };
  });
}
/** satu-satunya surat dari RAB → rekaman untuk Formulir Surat Tugas Personal (bukan baris Surat Tugas Kolektif) */
function rabStPersonal(row: StRecord, mak: string, doc: RabDoc): StRecord {
  const d = defaults(), KM = kamByKey(), found = (row.kam as string[]).map(k => KM[k]).filter((k): k is Kampung => !!k), unknown: string[] = row.kamBad || [];
  const codes: string[] = (row.ang as string[]).filter(c => pegMap()[c]), kegiatan = rabRoNama(doc.ro);
  const r: StRecord = { ...d, NO: nextNo([], yrOf(d.TGL_TERBIT_ST) || new Date().getFullYear()), kegiatan, MAK: mak, MAKSUD__TUJUAN: row.maksud, TGL_PERGI: row.pergi, TGL_PULANG: row.pulang,
    JENIS: row.jenis, _kampung: found.map(k => ({ k: kKey(k), pp: true })), TEMPAT_TUJUAN: found.length ? tujuanText(found) + (unknown.length ? ", " + unknown.join(", ") : "") : unknown.join(", "), ...(!pokJudul(ST_AKUN(false)).has(kegiatan) ? { _kegLain: true } : {}) };
  if (codes.length){ setLamp(r, codes); r.KD_NAMA_SPD = "999"; } else { const c = resolvePeg(row.peg); if (c) r.KD_NAMA_SPD = c; }
  const a = parseTgl(r.TGL_PERGI), b = parseTgl(r.TGL_PULANG); if (a && b && b >= a) r.LAMA_JALAN = dayDiff(a, b);
  return r;
}
/** Jadikan Surat Tugas: (1) pop up Maksud / tujuan perjalanan (wajib) → (2) langsung dibuat & masuk Daftar, per MAK. Petugas sekampung & setanggal persis
    → satu ST Terlampir, selain itu satu surat per orang (satu batch = kolektif). Nomor berurutan, tanggal terbit hari ini (bisa diubah di Daftar → Edit).
    Petugas yang sudah punya surat tugas di rentang tanggal itu, atau surat yang tidak lolos validasi → ERROR (dialog daftar kesalahan), surat itu tidak dibuat. */
let rabStPend: { doc: RabDoc; secs: RabSec[]; lanjut: boolean; tgl?: string } | null = null;
/** BLN/TW/SUB: tanggal berangkat dari pop up dipasang sementara ke perjalanan bagian itu selama surat dibuat, lalu dikosongkan lagi (RAB tetap tanpa tanggal) */
function rabWithTgl<T>(doc: RabDoc, ss: RabSec[], tgl: string, f: () => T): T { const T0 = doc.trips.filter(t => ss.includes(t.sec)), old = T0.map(t => t.pergi); T0.forEach(t => t.pergi = tgl); try{ return f(); } finally { T0.forEach((t, i) => t.pergi = old[i]); } }
interface RabStPlan { out: StRecord[]; errs: { who: string; msg: string }[]; noPeg: number; noTgl: number }
/** susun surat tugas dari perjalanan RAB + periksa (tanpa menyimpan): per MAK; petugas sekampung & setanggal persis → Terlampir */
function rabStPlan(doc: RabDoc, ss: RabSec[], maksud: string): RabStPlan {
  const T = doc.trips.filter(t => ss.includes(t.sec));
  const M = detMap(), P = pegMap(), noPeg = T.filter(t => !t.c && !t.rencana).length, noTgl = T.filter(t => t.c && !t.pergi).length, by = new Map<string, RabTrip[]>();
  const out: StRecord[] = [], errs: { who: string; msg: string }[] = [], clash = rabClashAll(doc);
  /* RencanaPengawas / RencanaPetugas belum punya petugas → tidak bisa dijadikan surat tugas; perjalanan yang bentrok juga tidak dibuat */
  for (const t of T.filter(rabIsRencana)) errs.push({ who: t.nama || "Rencana", msg: `belum ada petugas yang dipilih — ${t.nama || "Rencana"} tidak dapat dijadikan surat tugas` });
  for (const t of T.filter(t => t.c && t.pergi)){ const cm = clash.get(t); if (cm?.length){ for (const m of cm) errs.push({ who: rabPegNama(t).split(",")[0], msg: m }); continue; }
    const mk = M[t.key]?.a.mak || ""; (by.get(mk) || by.set(mk, []).get(mk)!).push(t); }
  for (const [mak, use] of by) for (const row of rabStRows(doc, use)){
    row.maksud = maksud;
    const r = rabStPersonal(row, mak, doc); r._noBiaya = true; r._rabId = doc._id;
    r.NO = nextNo(out.map(x => x.NO as string), yrOf(r.TGL_TERBIT_ST) || new Date().getFullYear());
    const nm = (c: string): string => String(P[c]?.nama || c).split(",")[0], who = (row.ang as string[]).length ? (row.ang as string[]).map(nm).join(", ") : String(row.peg).split(",")[0], e1: string[] = [];
    for (const o of obConflicts(r)) e1.push(obMsg(o));
    const v = validate(r, records, null, false); if (v && !/sudah punya surat tugas/.test(v)) e1.push(v.replace(/\.$/, ""));
    for (const cf of findConflicts(r, records, null, P)) e1.push(`${cf.nama.split(",")[0]} sudah memiliki surat tugas pada ${cf.tgl} (ST ${cf.nomor})`);
    for (const cf of findConflicts(r, out, null, P)) e1.push(`${cf.nama.split(",")[0]} bentrok dengan surat lain yang baru dibuat (${cf.tgl})`);
    if (e1.length){ for (const m of [...new Set(e1)]) errs.push({ who, msg: m }); continue; }
    out.push(r);
  }
  return { out, errs, noPeg, noTgl };
}
/** tampilkan dialog kesalahan; tombol "Lanjut" hanya bila masih ada surat lain yang bisa dibuat */
function rabStShowErr(pl: RabStPlan, sudahDibuat: boolean): void {
  const nCf = new Set(pl.errs.filter(x => /sudah memiliki surat tugas|bentrok/.test(x.msg)).map(x => x.who)).size, skipTxt = [pl.noPeg ? `${pl.noPeg} baris tanpa petugas terdaftar dilewati` : "", pl.noTgl ? `${pl.noTgl} baris belum bertanggal dilewati` : ""].filter(Boolean).join(" · ");
  $("#rseH").textContent = nCf ? "Petugas sudah memiliki surat tugas" : "Surat tugas tidak dapat dibuat";
  $("#rseMsg").textContent = `${nCf ? `${nCf} surat tidak bisa dibuat karena petugas sudah memiliki surat tugas di rentang tanggal yang sama.` : "Sebagian surat tidak lolos pemeriksaan."} ${sudahDibuat ? `${pl.out.length} surat lain berhasil ditambahkan ke Daftar.` : pl.out.length ? `${pl.out.length} surat lain bisa dibuat tanpa petugas di atas — pilih Lanjut, atau Batal untuk memperbaiki dulu.` : "Tidak ada surat yang bisa dibuat."}${skipTxt ? " " + skipTxt + "." : ""}`;
  $("#rseList").innerHTML = pl.errs.map(x => `<li><b>${esc(x.who)}</b> — ${esc(x.msg)}</li>`).join("");
  $("#rseGo").hidden = sudahDibuat || !pl.out.length; $("#rseOk").textContent = sudahDibuat ? "Mengerti" : pl.out.length ? "Batal" : "Mengerti";
  $<HTMLDialogElement>("#dRabStErr").showModal();
}
/** pop up Maksud / tujuan perjalanan */
function rabStAsk(): void {
  const pend = rabStPend; if (!pend) return; const { doc, secs } = pend, T = doc.trips.filter(t => secs.includes(t.sec)), first = secs.find(id => T.some(t => t.sec === id)) || secs[0];
  $("#rmInfo").textContent = `${T.filter(t => t.c).length} perjalanan petugas dari ${secs.filter(id => T.some(t => t.sec === id)).map(id => RAB_DEF[id].n).join(", ")} akan dijadikan surat tugas dan langsung masuk Daftar Surat Tugas.`;
  $<HTMLTextAreaElement>("#rmMaksud").value = rabCleanTitle(`${RAB_DEF[first].n.replace("Perjadin ", "")} — ${doc.nama}`) || rabCleanTitle(doc.nama);
  const rut = doc.jk === "rutin"; $("#rmTglBox").hidden = !rut; if (rut) $<HTMLInputElement>("#rmTgl").value = pend.tgl || "";
  $("#rmErr").hidden = true; $<HTMLDialogElement>("#dRabMaksud").showModal(); $<HTMLTextAreaElement>("#rmMaksud").select();
}
function rabStAuto(doc: RabDoc, secs: RabSec[]): void {
  if (!["form", "mass", "list"].some(v => canDo(v, "create"))) return toast("Anda tidak punya hak membuat surat tugas.", "warn");
  const ss = secs.length ? secs : RAB_SECS.filter(x => x.trip).map(x => x.id), T = doc.trips.filter(t => ss.includes(t.sec));
  if (!T.length) return toast("Belum ada perjalanan di bagian ini.", "warn");
  rabStPend = { doc, secs: ss, lanjut: false };
  if (doc.jk === "rutin"){ if (!T.some(t => t.c)) return toast("Belum ada petugas terdaftar di bagian ini.", "warn"); rabStAsk(); return; }   // BLN/TW/SUB: tanggal diisi di pop up, pemeriksaan sesudahnya
  /* pemeriksaan bentrok tanggal petugas dilakukan SEKARANG (saat klik), sebelum pop up maksud */
  const pl = rabStPlan(doc, ss, "—");
  if (pl.errs.length){ rabStShowErr(pl, false); return; }
  if (!pl.out.length) return toast([pl.noPeg ? `${pl.noPeg} baris tanpa petugas terdaftar` : "", pl.noTgl ? `${pl.noTgl} baris belum bertanggal` : ""].filter(Boolean).join(" · ") || "Tidak ada surat tugas yang bisa dibuat.", "warn");
  rabStAsk();
}
$("#rmCancel").onclick = () => $<HTMLDialogElement>("#dRabMaksud").close();
$("#rmGo").onclick = () => {
  const v = rabCleanTitle($<HTMLTextAreaElement>("#rmMaksud").value), pend = rabStPend;
  if (!v){ $("#rmErr").textContent = "Maksud / tujuan perjalanan wajib diisi."; $("#rmErr").hidden = false; $("#rmMaksud").focus(); return; }
  if (pend?.doc.jk === "rutin"){
    const tgl = $<HTMLInputElement>("#rmTgl").value; if (!isoDate(tgl)){ $("#rmErr").textContent = "Tanggal berangkat wajib diisi."; $("#rmErr").hidden = false; $("#rmTgl").focus(); return; }
    pend.tgl = tgl; $<HTMLDialogElement>("#dRabMaksud").close();
    rabWithTgl(pend.doc, pend.secs, tgl, () => { const pl = rabStPlan(pend.doc, pend.secs, v);
      if (pl.errs.length && !pend.lanjut){ rabStShowErr(pl, false); return; }
      rabStRun(pend.doc, pend.secs, v, pend.lanjut); });
    return; }
  $<HTMLDialogElement>("#dRabMaksud").close(); if (pend) rabStRun(pend.doc, pend.secs, v, pend.lanjut);
};
function rabStRun(doc: RabDoc, ss: RabSec[], maksud: string, lanjut: boolean): void {
  const pl = rabStPlan(doc, ss, maksud), { out, errs } = pl;
  if (out.length){
    ensureIds(out); records.push(...out); persist(); renderList(); buildLists();
    const nT = out.filter(r => lampOf(r).length).length;
    toast(`✓ ${out.length} surat tugas ditambahkan ke Daftar (No. ${out[0].NO}${out.length > 1 ? "–" + out[out.length - 1].NO : ""}): ${nT ? nT + " Terlampir" : ""}${nT && out.length - nT ? ", " : ""}${out.length - nT ? (out.length - nT) + " personal" : ""}${out.length > 1 ? " — kolektif" : ""}. Rincian biaya dibuat lewat Daftar → Edit.`, errs.length ? "warn" : "ok");
  }
  if (errs.length && !lanjut) rabStShowErr(pl, !!out.length);
}
$("#rseOk").onclick = () => $<HTMLDialogElement>("#dRabStErr").close();
$("#rseGo").onclick = () => { $<HTMLDialogElement>("#dRabStErr").close(); if (rabStPend){ rabStPend.lanjut = true; rabStAsk(); } };

/* ---------- ekspor Excel ---------- */
function rabXlsx(doc: RabDoc): void {
  const M = detMap(), wb = XLSX.utils.book_new(), dn = (k: string) => M[k] ? `${M[k].u} (${M[k].a.mak})` : "";
  const add = (name: string, aoa: unknown[][], w: number[]) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = w.map(x => ({ wch: x })); XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31)); };
  const mine = rabNeed(doc), all = rabNeedAll();
  add("Rekap", [[`RAB ${doc.nama}`], [`${doc.ro} ${roTitle(rabRoNama(doc.ro))} · T.A. ${angYear}`], [], ["Komponen", "Jumlah (Rp)"], ...RAB_SECS.filter(s => rabSecsOf(doc).includes(s.id) || rabSecHas(doc, s.id)).map(s => [s.n, rabSecTot(doc, s.id)]), ["TOTAL", rabTotal(doc)], [],
    ["Detil POK", "MAK", "Pagu", "Kebutuhan RAB ini", "RAB lain", "Sisa"], ...Object.keys(mine).map(k => { const d = M[k], v = mine[k], o = (all[k]?.v || 0) - v; return [d?.u || k, d?.a.mak || "", d ? rabPagu(d) : 0, v, o, (d ? rabPagu(d) : 0) - v - o]; })], [40, 30, 14, 16, 14, 14]);
  for (const s of RAB_SECS){
    if (RAB_PAJAK_SEC.includes(s.id)){ const L = doc.items.filter(l => l.sec === s.id); if (!L.length) continue; const P = L.map(rabPajak), V = L.map(rabPjVal), satu = s.id === "modal";
      add(s.n, [["No", "Uraian", "Volume", "Satuan", "Harga satuan", "Jumlah", "DPP", "PPN (%)", "PPN", "PPh", "PPh (%)", "Nilai PPh", "Total bayar", ...(satu ? [] : ["Dibebankan ke"])], ...L.map((l, i) => [i + 1, l.uraian, l.vol, l.sat, l.harga, rabLineTot(l), P[i].dpp, V[i].ppn, P[i].ppn, rabPphNm(V[i].pph), rabPphPct(V[i].pph), P[i].pph, P[i].bayar, ...(satu ? [] : [dn(l.key)])]),
        ["", "Jumlah", "", "", "", rabSecTot(doc, s.id), P.reduce((t, x) => t + x.dpp, 0), "", P.reduce((t, x) => t + x.ppn, 0), "", "", P.reduce((t, x) => t + x.pph, 0), P.reduce((t, x) => t + x.bayar, 0)], ...(satu ? [[], ["Dibebankan ke", dn(L[0].key)]] : [])], [5, 34, 8, 8, 14, 14, 14, 8, 12, 30, 8, 12, 14, 50]); continue; }
    if (s.id === "lembur"){ const L = doc.items.filter(l => l.sec === s.id); if (!L.length) continue;
      add(s.n, [["No", "Nama pegawai", "Uraian", "Volume (jam)", "Satuan", "Harga satuan", "Jumlah"], ...L.map((l, i) => [i + 1, l.nama || "", l.uraian, l.vol, "Jam", l.harga, rabLineTot(l)]), ["", "Jumlah", "", "", "", "", rabSecTot(doc, s.id)], [], ["Dibebankan ke", dn(L[0].key)]], [5, 30, 30, 12, 8, 14, 14]); continue; }
    if (!s.trip){ const L = doc.items.filter(l => l.sec === s.id); if (!L.length) continue;
      add(s.n, [["No", "Uraian", "Orang", "Volume", "Satuan", "Harga satuan", "Jumlah", "Dibebankan ke"], ...L.map((l, i) => [i + 1, l.uraian, l.org, l.vol, l.sat, l.harga, rabLineTot(l), dn(l.key)]), ["", "Jumlah", "", "", "", "", rabSecTot(doc, s.id), ""]], [5, 34, 8, 8, 10, 14, 14, 50]); continue; }
    const T = doc.trips.filter(t => t.sec === s.id); if (!T.length) continue;
    add(s.n.replace("Perjadin ", "Perjadin "), [["No", "Peran", "Petugas", "Pengawas", "Kampung tujuan (urut rute)", "Lintasan & transport", "Jenis", "Berangkat", "Kembali", "Hari", "Transport", "Uang harian", "Inap", "Hotel", "Jumlah", "Dibebankan ke"],
      ...T.map((t, i) => { const c = rabTripCost(doc, t), a = isoDate(t.pergi), b = rabTripEnd(t); return [i + 1, t.peran, rabPegNama(t), t.pml ? (t.pml.startsWith("~") ? t.pml.slice(1) : pegMap()[t.pml]?.nama || "") : "", rabKamTxt(t), rabLegs(doc, t).map(([k, v]) => `${k}: ${rupiah(num(v))}`).join("; "), t.jenis, a ? fmtDate(a) : "", b ? fmtDate(b) : "", num(t.hari), c.tr, c.uh, c.inap, c.hotel, c.jml, dn(t.key)]; }),
      ["", "", "Jumlah", "", "", "", "", "", "", "", "", "", "", "", rabSecTot(doc, s.id), ""]], [5, 10, 30, 24, 30, 60, 13, 18, 18, 6, 12, 12, 10, 10, 13, 44]);
  }
  const rows = rabTimelineRows(doc);
  if (rows.length){ const ts = rows.flatMap(r => r.trips), st = new Date(Math.min(...ts.map(t => isoDate(t.pergi)!.getTime()))), n = Math.min(92, Math.round((Math.max(...ts.map(t => rabTripEnd(t)!.getTime())) - st.getTime()) / 864e5) + 1);
    const days = Array.from({ length: n }, (_, i) => new Date(st.getFullYear(), st.getMonth(), st.getDate() + i));
    add("Timeline", [["Petugas", "Peran", ...days.map(d => `${d.getDate()} ${BLN_S[d.getMonth()]}`)], ...rows.map(r => [r.nama, r.peran, ...days.map(d => { const t = r.trips.find(x => isoDate(x.pergi)! <= d && d <= rabTripEnd(x)!); return t ? (rabDayMap(t).get(isoStr(d)) || []).map(rabKamNm).join(", ") || rabKamTxt(t) || RAB_DEF[t.sec].n : ""; })])], [30, 10, ...days.map(() => 11)]); }
  XLSX.writeFile(wb, `RAB ${doc.nama.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 60)} ${angYear}.xlsx`); toast("RAB diekspor ke Excel.", "ok");
}

/* ================= DAFTAR RAB (seperti Daftar Surat Tugas) ================= */
function rblList(): RabDoc[] {
  const q = acNorm($("#rblQ").value.trim()).split(/\s+/).filter(Boolean), bl = $<HTMLSelectElement>("#rblBln").value, P = pegMap();
  return [...rabDB].reverse().filter(d => (bl === "" || rabMonths(d).includes(+bl)) && (!q.length || q.every(t => acNorm([d.nama, d.ro, rabRoNama(d.ro), ...d.trips.map(x => (x.c && P[x.c]?.nama) || x.nama), ...d.items.map(l => l.uraian), ...[...d.items, ...d.trips].map(x => detMap()[x.key]?.a.mak || "")].join(" ")).includes(t))));
}
function renderRabList(): void {
  angYearUI();
  { const el = $<HTMLSelectElement>("#rblBln"), v = el.value; el.innerHTML = `<option value="">Semua bulan</option>` + BULAN.map((b, i) => `<option value="${i}">${b}</option>`).join(""); el.value = v; }
  const list = rblList(); let sum = 0;
  $("#rblTbl tbody").innerHTML = list.map(d => { const tot = rabTotal(d), pg = pokDetil().filter(x => x.a.ro === d.ro).reduce((s0, x) => s0 + rabPagu(x), 0), sisa = pg - tot; sum += tot;
    const maks = [...new Set([...d.items, ...d.trips].map(x => detMap()[x.key]?.a.mak).filter(Boolean))] as string[];
    return `<tr data-rbl="${esc(d._id)}"><td class="no"><b>${rabDB.length - rabDB.indexOf(d)}</b></td>
      <td><span class="lt-title" data-rba="open" title="Buka RAB">${esc(d.nama || "(tanpa nama)")}</span> <span class="tag${rabIsDukman(d.ro) ? " warn" : ""}">${rabIsDukman(d.ro) ? "Belanja Dukman" : "RAB PPIS"}</span><div class="lsub one">dibuat ${esc(d.dibuat || "")} · ${d.trips.length} perjalanan · ${d.items.length} baris biaya</div><div class="rbl-secs">${rabSecsOf(d).map(s0 => `<span class="tag">${esc(RAB_DEF[s0].n)}</span>`).join("")}</div></td>
      <td><div style="font-size:13px">${esc(d.ro)}</div><div class="lsub one" title="${esc(maks.join(", "))}">${esc(roTitle(rabRoNama(d.ro)).slice(0, 60))}${maks.length ? ` · ${maks.length} MAK` : ""}</div></td>
      <td>${esc(rabBlnTxt(d))}</td>
      <td class="num"><b>Rp ${rupiah(tot)}</b></td>
      <td class="num"><span class="${sisa < 0 ? "bad" : "ok"}">${sisa < 0 ? "−" : ""}Rp ${rupiah(Math.abs(sisa))}</span></td>
      <td class="acts"><button class="btn sm pri" data-rba="open">Buka</button> <button class="btn sm" data-rba="xls">Excel</button> <button class="ib" data-rba="dup" title="Duplikat">${IC.dup}</button><button class="ib del" data-rba="del" title="Hapus">${IC.del}</button></td></tr>`; }).join("")
    || `<tr><td colspan="7" class="muted" style="text-align:center;padding:24px">${rabDB.length ? "Tidak ada yang cocok." : `Belum ada RAB di T.A. ${esc(angYear)}. Klik <b>+ RAB baru</b>.`}</td></tr>`;
  $("#rblInfo").textContent = list.length ? `${list.length} RAB · total Rp ${rupiah(sum)}` : "";
}
$("#rblQ").addEventListener("input", debounce(() => renderRabList(), 150));
$("#rblBln").addEventListener("change", () => renderRabList());
$("#rblNew").onclick = () => { $("#rabHead").dataset.new = "1"; rabSecSel = new Set(); $("#rabNama").value = ""; show("rab"); $<HTMLSelectElement>("#rabRo").value = ""; renderRab(); };
$("#rblTbl").addEventListener("click", e => {
  const tr = tg(e).closest<HTMLElement>("tr[data-rbl]"), a = tg(e).closest<HTMLElement>("[data-rba]")?.dataset.rba; if (!tr || !a) return;
  const d = rabDB.find(x => x._id === tr.dataset.rbl); if (!d) return;
  if (a === "open"){ rabShowDoc(d); return; }
  if (a === "xls") return rabXlsx(d);
  if (a === "dup"){ const c: RabDoc = { ...clone(d), _id: newId(), nama: d.nama + " (salinan)", dibuat: today() }; delete c.rpdIn; c.items.forEach(l => l.id = newId()); c.trips.forEach(t => t.id = newId());
    rabDB.push(c); rabSave(); renderRabList(); return toast("Salinan RAB dibuat."); }
  if (a === "del" && confirm(`Hapus RAB "${d.nama}"?`)){
    if (d.rpdIn?.length && confirm("Kurangi juga isian RPD yang dulu dimasukkan dari RAB ini?")) for (const r of d.rpdIn){ const x = rpdOf(r.key); x[r.m] = Math.max(0, num(x[r.m]) - r.v); }
    rabDB = rabDB.filter(x => x !== d); if (rabCur === d._id) rabCur = null; rabSave(); renderRabList(); toast("RAB dihapus."); }
});
$("#rblExp").onclick = () => {
  const list = rblList(); if (!list.length) return toast("Belum ada RAB untuk diekspor.", "warn");
  const aoa: unknown[][] = [["No", "Nama RAB", "RO", "Judul RO", "Bulan", "Bagian", "Perjalanan", "Baris biaya", "Total RAB", "Pagu RO", "Sisa pagu RO", "Dibuat"]];
  list.forEach((d, i) => { const tot = rabTotal(d), pg = pokDetil().filter(x => x.a.ro === d.ro).reduce((s0, x) => s0 + rabPagu(x), 0);
    aoa.push([i + 1, d.nama, d.ro, roTitle(rabRoNama(d.ro)), rabBlnTxt(d), rabSecsOf(d).map(s0 => RAB_DEF[s0].n).join(", "), d.trips.length, d.items.length, tot, pg, pg - tot, d.dibuat || ""]); });
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = [5, 36, 16, 40, 11, 40, 10, 10, 14, 14, 14, 16].map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Daftar RAB"); XLSX.writeFile(wb, `Daftar RAB ${angYear}.xlsx`); toast("Daftar RAB diekspor.", "ok");
};
