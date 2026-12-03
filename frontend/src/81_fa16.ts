/* ================= Pengaturan › Upload Laporan FA 16 → realisasi RPD =================
   Laporan "FA Detail (16 Segmen)" SAKTI (GLP039 LAPORAN REALISASI SP2D): judul berisi "Periode <Bulan> <Tahun>", baris berjenjang
   Program (GG) → Kegiatan (GG.2897) → KRO (BMA) → RO (BMA.004) → Komponen (052) → Subkomponen (052.0A) → Akun (521211) → Item ("000449. Konsumsi FGD"),
   kolom nilai dicari dari judul kolom "Periode Ini" (posisi kolom bergeser karena sel gabungan → dipakai sel angka pertama dalam rentang judulnya).
   Nilai "Periode Ini" > 0 tiap item dicocokkan ke detil POK (MAK + uraian item) lalu ditulis ke bulan itu di RPD; bulan lain tidak disentuh. */
interface Fa16Row { mak: string; ro: string; item: string; v: number }
interface Fa16File { name: string; year: string; month: number; how: string; rows: Fa16Row[]; nRow: number; err?: string; hit?: number; miss?: Fa16Row[]; done?: boolean }
let fa16Q: Fa16File[] = [];

/** nama bulan ternormalisasi — dihitung saat dipakai (acNorm baru ada setelah 90_beranda.ts dimuat) */
const faBln = (): string[] => BULAN.map(b => acNorm(b));
/** bulan & tahun dari teks: "Periode Februari 2026", "Bulan : Maret", "s.d. 31 Maret 2026", "02/2026" */
function fa16Month(text: string): { m: number; y: string } | null {
  const t = acNorm(text), y = (t.match(/\b(20\d{2})\b/) || [])[1] || "";
  const ix = faBln().findIndex(b => new RegExp(`\\b${b}\\b`).test(t)); if (ix >= 0) return { m: ix, y };
  const nm = t.match(/\b(0?[1-9]|1[0-2])\s*[-/.]\s*(20\d{2})\b/) || t.match(/\bbulan\s*:?\s*(0?[1-9]|1[0-2])\b/); if (nm) return { m: +nm[1] - 1, y };
  return null;
}
async function fa16Parse(file: File): Promise<Fa16File> {
  const out: Fa16File = { name: file.name, year: "", month: -1, how: "", rows: [], nRow: 0 };
  try{
    const wb = XLSX.read(await file.arrayBuffer()), ws = wb.Sheets[wb.SheetNames[0]];
    const A = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "" });
    /* 1. periode: 15 baris teratas, lalu nama berkas */
    for (let r = 0; r < Math.min(15, A.length) && out.month < 0; r++){ const s = A[r].map(x => String(x)).join(" "); if (!/periode|bulan|s\.?\s*d\.?|sampai/i.test(s)) continue; const p = fa16Month(s); if (p){ out.month = p.m; out.year = p.y; out.how = "judul: " + s.replace(/\s+/g, " ").trim().slice(0, 40); } }
    if (out.month < 0){ const p = fa16Month(file.name.replace(/[_]+/g, " ")); if (p){ out.month = p.m; out.year = p.y; out.how = "nama berkas"; } }
    if (!out.year) for (let r = 0; r < Math.min(15, A.length) && !out.year; r++){ const m = A[r].map(x => String(x)).join(" ").match(/\bTA\s*(20\d{2})\b|\b(20\d{2})\b/i); if (m) out.year = m[1] || m[2]; }
    /* 2. kolom "Periode Ini": rentang = kolom judul s.d. sebelum judul berikutnya di baris yang sama */
    let hr = -1, c0 = -1;
    for (let r = 0; r < Math.min(30, A.length) && hr < 0; r++) A[r].forEach((x, c) => { if (hr < 0 && /^(realisasi\s+)?periode\s+ini$/i.test(String(x).trim())){ hr = r; c0 = c; } });
    if (hr < 0) throw new Error("kolom \"Periode Ini\" tidak ditemukan");
    let c1 = c0; while (c1 + 1 < A[hr].length && !String(A[hr][c1 + 1]).trim()) c1++;
    const valOf = (r: number): number => { for (let c = c0; c <= c1; c++){ const x = A[r]?.[c]; if (x !== "" && x != null){ const n = typeof x === "number" ? x : num(String(x).replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".")); if (!isNaN(n)) return n; } } return 0; };
    /* 3. baris berjenjang: kode dikenali dari bentuknya, bukan dari posisi kolom */
    let keg = "", ro = "", komp = "", sub = "", akun = "";
    for (let r = hr + 1; r < A.length; r++){
      const first = A[r].slice(0, c0).map(x => String(x).trim()).find(Boolean) || ""; if (!first) continue;
      let m: RegExpMatchArray | null;
      if (/^[A-Z]{2}$/.test(first)){ keg = ro = komp = sub = akun = ""; }   // program (GG, WA, …)
      else if ((m = first.match(/^[A-Z]{2}\.(\d{4})$/))){ keg = m[1]; ro = komp = sub = akun = ""; }   // kegiatan: GG.2897, WA.2886
      else if (/^[A-Z0-9]{3}\.[A-Z0-9]{3}$/.test(first) && keg){ ro = keg + "." + first; komp = sub = akun = ""; }
      else if (/^\d{3}$/.test(first) && ro){ komp = first; sub = akun = ""; }
      else if ((m = first.match(/^(\d{3})\.([0-9A-Z]+)$/)) && komp){ sub = m[2].replace(/^0+(?=[A-Z0-9])/, ""); akun = ""; }
      else if (/^\d{6}$/.test(first) && ro){ akun = first; }
      else if ((m = first.match(/^\d{6}\.\s*(.+)$/)) && akun){ out.nRow++; const v = valOf(r); if (v > 0) out.rows.push({ mak: [ro, komp, sub, akun].join("."), ro, item: m[1].trim(), v }); }
    }
    if (out.month < 0) out.err = "bulan periode tidak terbaca (judul & nama berkas)";
  }catch(e){ out.err = (e as Error).message; }
  return out;
}
/** pasangkan baris FA 16 ke detil POK T.A. aktif: MAK + uraian item (urutan kemunculan untuk uraian kembar); tidak ketemu → akun ber-1 detil */
function fa16Match(f: Fa16File): Map<string, number> {
  const D = pokDetil(), by = new Map<string, Detil[]>(), out = new Map<string, number>(), used = new Map<string, number>(); f.miss = [];
  for (const d of D){ const k = d.a.mak + "#" + acNorm(d.u); (by.get(k) || by.set(k, []).get(k)!).push(d); }
  for (const x of f.rows){
    const k = x.mak + "#" + acNorm(x.item), n = used.get(k) || 0, ds = by.get(k);
    let d = ds?.[Math.min(n, ds.length - 1)]; used.set(k, n + 1);
    if (!d){ /* uraian di FA terpotong / sedikit beda: detil se-MAK yang namanya diawali uraian FA (atau sebaliknya), utamakan yang belum terpakai; akun ber-1 detil → detil itu */
      const same = D.filter(y => y.a.mak === x.mak), q = acNorm(x.item), pre = same.filter(y => { const u = acNorm(y.u); return u.startsWith(q) || q.startsWith(u); });
      d = pre.find(y => !out.has(y.key)) || pre[0] || (same.length === 1 ? same[0] : undefined); }
    if (!d){ f.miss.push(x); continue; }
    out.set(d.key, (out.get(d.key) || 0) + x.v);
  }
  f.hit = out.size; return out;
}
/** jalankan fn dengan data anggaran (POK, RPD) tahun y tanpa mengganti T.A. aktif di layar; perubahan RPD tahun y disimpan */
function fa16DiTahun<T>(y: string, fn: () => T, simpan = false): T {
  const y0 = angYear, ganti = y !== y0;
  if (ganti){ angYear = y; angLoad(y); _detC = null; }
  try{ const r = fn(); if (simpan) persistAng(); return r; }
  finally{ if (ganti){ angYear = y0; angLoad(y0); _detC = null; } }
}
/** status berkas: siap bila bulan & tahun terbaca dan POK tahun itu ada */
const fa16Siap = (f: Fa16File): boolean => !f.err && !!f.year && !!pokGet(f.year);
function renderFa16(): void {
  const tb = $("#fa16Tbl tbody"); if (!tb) return;
  /* dikelompokkan per tahun anggaran (tahun dari judul / nama berkas), tiap tahun ditulis ke RPD tahun itu sendiri */
  const ys = [...new Set(fa16Q.map(f => f.year || "?"))].sort();
  tb.innerHTML = ys.map(y => { const L = fa16Q.map((f, i) => ({ f, i })).filter(x => (x.f.year || "?") === y), siap = L.filter(x => fa16Siap(x.f)).length;
    const head = `<tr class="fa16-y"><td colspan="6"><b>${y === "?" ? "Tahun tidak terbaca" : `T.A. ${esc(y)}`}</b> <span class="muted">· ${L.length} berkas${y !== "?" ? ` · ${siap} siap ditulis ke RPD ${esc(y)}` : ""}</span>${y !== "?" && !pokGet(y) ? ` <span class="tag warn">POK T.A. ${esc(y)} belum diimpor — impor dulu di Database › POK</span>` : ""}${y === angYear ? ` <span class="tag">T.A. aktif</span>` : ""}</td></tr>`;
    return head + L.map(({ f, i }) => { const ok = fa16Siap(f);
      const dup = ok && fa16Q.some((g, j) => j > i && fa16Siap(g) && g.year === f.year && g.month === f.month);
      const st = dup ? `<span class="tag warn">bulan sama dengan berkas di bawahnya — tidak dipakai</span>` : f.err ? `<span class="tag warn">${esc(f.err)}</span>` : !f.year ? `<span class="tag warn">tahun tidak terbaca</span>` : !pokGet(f.year) ? `<span class="tag warn">POK T.A. ${esc(f.year)} belum ada</span>` : f.done ? `<span class="tag ok">tersinkron ke RPD ${esc(f.year)}</span>` : `<span class="tag">siap</span>`;
      return `<tr><td><div class="lt-title">${esc(f.name)}</div>${f.miss?.length ? `<div class="lsub bad" title="${esc(f.miss.slice(0, 20).map(x => `${x.mak} · ${x.item}`).join("\n"))}">${f.miss.length} item tidak cocok dengan POK ${esc(f.year)}</div>` : ""}</td>
        <td>${f.month >= 0 ? `<b>${BULAN[f.month]} ${esc(f.year)}</b><div class="lsub">${esc(f.how)}</div>` : "–"}</td>
        <td class="num">${f.nRow}<div class="lsub">${f.rows.length} &gt; 0</div></td><td class="num">${ok ? f.hit ?? "–" : "–"}<div class="lsub">Rp ${rupiah(f.rows.reduce((t, x) => t + x.v, 0))}</div></td><td>${st}</td>
        <td><button type="button" class="ib del" data-fax="${i}" title="Keluarkan dari antrean">${fi("trash")}</button></td></tr>`; }).join(""); }).join("")
    || `<tr><td colspan="6" class="muted" style="text-align:center;padding:16px">Belum ada berkas — pilih satu atau beberapa laporan FA 16 bulanan (.xlsx / .xls), boleh dari tahun yang berbeda.</td></tr>`;
  const use = fa16Q.filter(fa16Siap), ty = [...new Set(use.map(f => f.year))].sort();
  $<HTMLButtonElement>("#fa16Go").disabled = !use.length; $("#fa16Info").textContent = fa16Q.length ? `${fa16Q.length} berkas · ${use.length} siap${ty.length ? ` (T.A. ${ty.join(", ")})` : ""}` : "";
}
$("#fa16File").addEventListener("change", async e => {
  const fs = [...(tg(e).files || [])]; tg(e).value = ""; if (!fs.length) return;
  $("#fa16Info").textContent = `Membaca ${fs.length} berkas…`;
  for (const f of fs){ const p = await fa16Parse(f); if (!p.err && !p.year) p.err = "tahun periode tidak terbaca (judul & nama berkas)";
    if (fa16Siap(p)) fa16DiTahun(p.year, () => fa16Match(p)); fa16Q = fa16Q.filter(x => x.name !== p.name); fa16Q.push(p); }
  fa16Q.sort((a, b) => (a.year + String(a.month).padStart(2, "0")).localeCompare(b.year + String(b.month).padStart(2, "0"))); renderFa16();
});
$("#fa16Tbl").addEventListener("click", e => { const i = tg(e).closest<HTMLElement>("[data-fax]")?.dataset.fax; if (i == null) return; fa16Q.splice(+i, 1); renderFa16(); });
$("#fa16Clr").addEventListener("click", () => { fa16Q = []; renderFa16(); });
$("#fa16Go").addEventListener("click", () => {
  if (!canWrite("rpd")) return toast("Anda tidak punya hak mengubah RPD.", "warn");
  const use = fa16Q.filter(fa16Siap); if (!use.length) return;
  const zero = $<HTMLInputElement>("#fa16Zero").checked, ys = [...new Set(use.map(f => f.year))].sort();
  const daftar = ys.map(y => `T.A. ${y}: ${[...new Set(use.filter(f => f.year === y).map(f => f.month))].sort((a, b) => a - b).map(m => BULAN[m]).join(", ")}`).join("\n");
  if (!confirm(`Tulis realisasi "Periode Ini" ke RPD:\n${daftar}${zero ? "\n\nDetil tanpa realisasi di bulan itu diisi 0." : "\n\nDetil tanpa realisasi di bulan itu tidak diubah."}\nBulan lain tidak berubah.`)) return;
  let nSet = 0, tot = 0;
  for (const y of ys) fa16DiTahun(y, () => {
    const U = use.filter(f => f.year === y), months = [...new Set(U.map(f => f.month))].sort((a, b) => a - b);
    for (const m of months){
      const per = fa16Match(U.filter(x => x.month === m).slice(-1)[0]);   // satu laporan FA 16 = realisasi lengkap satu bulan → berkas bulan sama: yang terakhir dipilih yang dipakai
      if (zero) for (const k of Object.keys(rpdDB)) if (!per.has(k) && num(rpdDB[k][m])) rpdOf(k)[m] = 0;
      for (const [k, v] of per){ rpdOf(k)[m] = v; nSet++; tot += v; }
    }
  }, true);
  use.forEach(f => f.done = true); _detC = null; renderFa16(); if (document.querySelector("#v-rpd.on")) renderRpd();
  toast(`RPD diperbarui dari FA 16: ${nSet} isian detil, total Rp ${rupiah(tot)} — ${ys.map(y => "T.A. " + y).join(", ")}.`, "ok");
});
