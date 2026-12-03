/* ================= KAK (Kerangka Acuan Kerja) — menu Laporan › KAK =================
   Satu KAK per Rincian Output (RO). Identitas, sasaran keluaran & ringkasan pagu diambil dari POK RO tahun anggaran (bisa diubah), disimpan di st.lapdin.kak.
   Bentuk dokumen mengikuti template database/seed/template/kak.docx (KAK_TPL):
     judul "KERANGKA ACUAN KERJA / TAHUN ANGGARAN …", tabel identitas 7 baris, bagian bernomor
     (Maksud dan Tujuan · Waktu Kegiatan · Petugas · Kebutuhan Anggaran · Keluaran), tabel tanda tangan PPK & penanggung jawab.
   Tanda tangan tidak pernah disisipkan (ditandatangani basah). Ekspor .docx (template asli) dan .doc (HTML Word). */
const KAK_KEY = "st.lapdin.kak", KAK_HEADS = ["Maksud dan Tujuan", "Waktu Kegiatan", "Petugas", "Kebutuhan Anggaran", "Keluaran"];
let kakDB: KakDoc[] = LS.get<KakDoc[]>(KAK_KEY, []), kakCur: string | null = null;
const kakUndo = new Map<string, string>();
const kakSave = (): void => { LS.set(KAK_KEY, kakDB); };
const kakSaveSoon = debounce(kakSave, 600);
const kakGet = (id: string | null): KakDoc | undefined => id ? kakDB.find(x => x._id === id) : undefined;
const kakTotal = (k: KakDoc): number => k.agg.reduce((s, a) => s + num(a.nilai), 0);
const kakTouch = (k: KakDoc): void => { k.diubah = new Date().toISOString(); kakSaveSoon(); };
const kakEdit = (): boolean => canWrite("kak");
/* nama KRO: KRO_NAMA (70_excel.ts) */
const joinDanK = (xs: string[]): string => xs.length < 2 ? (xs[0] || "") : xs.slice(0, -1).join("; ") + "; dan " + xs[xs.length - 1];
/** Huruf Judul ala dokumen dinas: kata sambung tetap kecil, singkatan survei (SUSENAS, SAKERNAS, BPS, …) tetap kapital */
const kakTitle = (s: string): string => String(s || "").split(/(\s+|\/)/).map((w, i) => /^(BPS|SUSENAS|SAKERNAS|SKP|PES|PCL|PML|KSA|SPKRT|IMK|IBS|LTU|VIP|SBH|SITASI|ST2023|SE2026)$/.test(w) ? w : i && /^(dan|dari|yang|untuk|di|ke|pada|atau|dengan|serta)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join("");
const pegNip = (c: string): string => { const n = String(pegMap()[c]?.nip || "").trim(); return n && !/^-+$/.test(n) ? n : ""; };

/* ---------- KAK dari RO (POK T.A.): identitas, judul, sasaran keluaran, ringkasan pagu per MAK — tidak bergantung pada RAB ---------- */
type KakAuto = Omit<KakDoc, "_id" | "dibuat" | "diubah" | "maksud" | "pj" | "pjJab">;
/** daftar RO di POK tahun anggaran aktif (semua RO, termasuk 2886 Dukungan Manajemen) */
const kakRos = (): [string, string][] => [...new Map(angPok().akun.map((a): [string, string] => [a.ro, a.roNama])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
function kakFromRo(ro: string): KakAuto {
  const A = angPok().akun.filter(a => a.ro === ro), a0 = A[0], roNm = kakTitle(roTitle(String(a0?.roNama || ""))) || ro;
  /* pagu per MAK tingkat subkomponen (tanpa akun): GG.<kegiatan>.<KRO>.<RO>.<komponen>.<subkomponen>; keterangan = jenis belanja (nama akun) */
  const by = new Map<string, { v: number; ket: Set<string> }>();
  for (const d of pokDetil().filter(x => x.a.ro === ro)){ const g = d.a.mak.split(".").slice(0, 5).join("."), o = by.get(g) || { v: 0, ket: new Set<string>() }; o.v += rabPagu(d); o.ket.add(kakTitle(String(d.a.nama || "").replace(/^Belanja\s+/i, "belanja "))); by.set(g, o); }
  const agg = [...by.entries()].filter(([, o]) => o.v).sort((x, y) => x[0].localeCompare(y[0])).map(([g, o]): KakAgg => ({ mak: "GG." + g, nilai: o.v, ket: [...o.ket].join(", ").toLowerCase() }));
  const komps = [...new Set(A.map(a => `${kakTitle(a.kompNama)} (${a.komp})`))];
  const kroK = ro.split(".").slice(0, 2).join("."), kroN = KRO_NAMA[ro.split(".")[1] || ""] || "", tot = agg.reduce((s, x) => s + x.nilai, 0);
  return { roKey: ro, tahun: angYear, kl: "Badan Pusat Statistik (BPS)", program: "Program Penyediaan dan Pelayanan Informasi Statistik (054.01.GG)",
    aktivitas: a0 ? `${kakTitle(a0.kegNama)} (${a0.keg})` : "", kro: kroN ? `${kroN} (${kroK})` : kroK, ro: `${roNm} (${ro})`, komponen: joinDanK(komps), judul: roNm,
    waktu: `Kegiatan dilaksanakan pada Tahun Anggaran ${angYear}.`, petugas: "",
    aggIntro: `Pelaksanaan kegiatan ${roNm}, dengan pagu anggaran sebesar Rp${rupiah(tot)}:`, agg,
    keluaran: `Tersedianya ${roNm} sebagai Rincian Output (RO) ${ro} Tahun Anggaran ${angYear}.`, ppk: String(roleHolders(["PPK"])[0]?.kode || "") };
}
/** RO sumber KAK: roKey, atau (KAK lama dari RAB) RO RAB asalnya, atau kode dalam kurung di kolom Rincian output */
const kakRoOf = (k: KakDoc): string => k.roKey || rabDB.find(d => d._id === k.rab)?.ro || (String(k.ro).match(/\(([0-9A-Z]{4}\.[0-9A-Z.]+)\)\s*$/) || [])[1] || "";
function kakOpenRo(ro: string): void {
  let k = kakDB.find(x => kakRoOf(x) === ro && x.tahun === angYear);
  if (!k){ const now = new Date().toISOString(); k = { _id: newId(), ...kakFromRo(ro), maksud: "", pj: "", pjJab: "", dibuat: now, diubah: now }; kakDB.push(k); kakSave(); toast("KAK dibuat dari RO — lengkapi Maksud dan Tujuan, Waktu, Petugas, dan penanda tangan.", "ok"); }
  kakCur = k._id; renderKak(); requestAnimationFrame(() => $("#kakEd").scrollIntoView({ behavior: "smooth", block: "start" }));
}

/* ---------- tampilan ---------- */
function renderKak(): void {
  angYearUI();
  const sel = $<HTMLSelectElement>("#kakRo"), cur = sel.value, ros = kakRos();
  sel.innerHTML = ros.length ? `<option value="">— pilih Rincian Output (RO) T.A. ${esc(angYear)} (${ros.length}) —</option>` + ros.map(([r, n]) => `<option value="${esc(r)}">${esc(r)} · ${esc(roTitle(n).slice(0, 80))}${kakDB.some(k => kakRoOf(k) === r && k.tahun === angYear) ? " · KAK sudah ada" : ""}</option>`).join("")
    : `<option value="">— POK T.A. ${esc(angYear)} belum berisi RO — impor POK dulu di Database › POK —</option>`;
  sel.value = ros.some(([r]) => r === cur) ? cur : ""; $<HTMLButtonElement>("#kakNew").disabled = !kakEdit();
  { const q = $<HTMLInputElement>("#kakRoQ"); q.placeholder = ros.length ? `Ketik kode RO (mis. 2902 BMA 006) atau nama RO / komponen / akun — ${ros.length} RO di POK T.A. ${angYear}` : `POK T.A. ${angYear} belum berisi RO — impor POK dulu di Database › POK`;
    if (document.activeElement !== q){ const r0 = sel.value; q.value = r0 ? `${r0} ${roTitle(ros.find(([r]) => r === r0)?.[1] || "")}` : ""; } }
  renderKakEd();
}
/** daftar KAK (menu Laporan › Daftar) */
function renderKakList(): void {
  const list = kakDB.filter(ldThOk).sort((a, b) => b.diubah.localeCompare(a.diubah));
  $("#kakTbl tbody").innerHTML = list.map(k => `<tr data-kid="${esc(k._id)}" class="${k._id === kakCur ? "on" : ""}"><td><div class="lt-title" data-ka="open">${esc(k.judul || "(tanpa judul)")}</div><div class="lsub">${esc(k.aktivitas)}</div></td>
      <td style="font-size:12.5px">${esc(k.ro)}</td><td class="hide-sm">${esc(k.tahun)}</td><td class="num hide-sm">Rp ${rupiah(kakTotal(k))}</td>
      <td class="acts"><button class="btn sm" data-ka="prev" title="Pratinjau dokumen">${fi("eye")}</button><button class="btn sm pri" data-ka="docx" title="Unduh KAK (.docx, format template)">.docx</button><button class="btn sm" data-ka="doc" title="Unduh KAK (.doc)">.doc</button><button class="ib" data-ka="open" title="Edit">${fi("edit")}</button>${canDo("kak", "edit") ? `<button class="ib del" data-ka="del" title="Hapus KAK">${fi("trash")}</button>` : ""}</td></tr>`).join("")
    || `<tr><td colspan="5" class="muted" style="text-align:center;padding:24px">Belum ada KAK — buat lewat menu Laporan › KAK.</td></tr>`;
  $("#kakInfo").textContent = kakDB.length ? `${kakDB.length} KAK` : ""; $("#cKakD").textContent = String(kakDB.length);
}
function renderKakEd(): void {
  const k = kakGet(kakCur), ed = $("#kakEd"); if (!k){ ed.hidden = true; ed.innerHTML = ""; return; }
  if (!lapAi) void lapAiLoad();
  ed.hidden = false; const can = kakEdit(), ai = !!lapAi?.aktif && can; ed.classList.toggle("lp-locked", !can);
  const f = (key: keyof KakDoc, lab: string, cls = "c12", ph = "") => `<div class="${cls}"><label>${lab}</label><input data-kf="${key}" value="${esc(String(k[key] ?? ""))}" placeholder="${esc(ph)}"></div>`;
  const ta = (key: "maksud" | "waktu" | "petugas" | "keluaran", rows: number, ph: string) => `<div class="kak-sec"><textarea data-kf="${key}" rows="${Math.min(18, Math.max(rows, String(k[key] || "").split("\n").length + 1))}" placeholder="${esc(ph)}">${esc(k[key])}</textarea>
      ${can ? `<div class="actions" style="justify-content:flex-start;margin:4px 0 0">${aiGemBtn(k._id + key, `data-ke="gem" data-ks="${key}"`)}${kakUndo.has(k._id + key) ? `<button class="btn sm" type="button" data-ke="undo" data-ks="${key}">↶ Urungkan</button>` : ""}</div>` : ""}
      ${aiGemHtml(k._id + key, "ke", `data-ks="${key}"`)}</div>`;
  const peg = pegawai.filter(p => !isMitra(p) && !isSystemPeg(p)), pegOpt = (cur: string) => `<option value="">— pilih pegawai —</option>` + peg.map(p => `<option value="${esc(p.kode)}" ${String(p.kode) === cur ? "selected" : ""}>${esc(p.nama)}</option>`).join("");
  const ro = kakRoOf(k), roAda = !!ro && angPok().akun.some(a => a.ro === ro);
  ed.innerHTML = `<div class="ltool"><h2 style="margin:0">KAK · ${esc(k.judul)}</h2><span class="spacer"></span>
      ${can && roAda ? `<button class="btn" type="button" data-ke="sync" title="Ambil lagi identitas & kebutuhan anggaran dari POK RO ${esc(ro)} (Maksud & Tujuan, Waktu, Petugas, Keluaran, penanda tangan tetap)">↻ Isi ulang dari RO</button>` : ""}
      <button class="btn" type="button" data-ke="close">Tutup</button><button class="btn" type="button" data-ke="prev" data-ro-ok>${fi("eye")} Pratinjau</button>${can ? `<button class="btn" type="button" data-ke="save">${fi("disk")} Simpan</button>` : ""}<button class="btn" type="button" data-ke="doc" data-ro-ok>${fi("download")} .doc</button><button class="btn pri" type="button" data-ke="docx" data-ro-ok>${fi("download")} Unduh .docx</button></div>
    ${!roAda ? `<div class="lp-lockmsg">RO ${esc(ro || "asal")} KAK ini tidak ada di POK T.A. ${esc(angYear)} — isian tetap bisa diubah manual.</div>` : `<div class="hint">${fi("lock")} Sumber: Rincian Output <b>${esc(ro)}</b> di POK T.A. ${esc(angYear)}.</div>`}
    <h3 class="lp-h">Kerangka Acuan Kerja · Tahun Anggaran</h3>
    <div class="grid">${f("tahun", "Tahun anggaran", "c3")}${f("judul", "Nama kegiatan", "c9")}${f("kl", "Kementerian Negara / Lembaga", "c6")}${f("program", "Program", "c6")}
      ${f("aktivitas", "Aktivitas", "c6")}${f("kro", "Klasifikasi rincian output", "c6")}${f("ro", "Rincian output")}${f("komponen", "Komponen")}</div>
    <h3 class="lp-h">1. Maksud dan Tujuan</h3>${ta("maksud", 6, "Latar belakang singkat, maksud, dan tujuan kegiatan. Pisahkan paragraf dengan baris baru.")}
    ${!ai && lapAi && !lapAi.aktif && can ? `<div class="hint">Asisten Gemini belum aktif — ${isAdmin ? "isi API key di Manajemen User." : "minta Admin mengisi API key di Manajemen User."}</div>` : ""}
    <h3 class="lp-h">2. Waktu Kegiatan</h3>${ta("waktu", 2, "Pelaksanaan lapangan dilakukan pada rentang tanggal …")}
    <h3 class="lp-h">3. Petugas</h3>${ta("petugas", 2, "Petugas terdiri dari …")}
    <h3 class="lp-h">4. Kebutuhan Anggaran <span class="muted" style="font-weight:400;font-size:13px">· total Rp ${rupiah(kakTotal(k))}</span></h3>
    <div class="grid">${f("aggIntro", "Kalimat pengantar")}</div>
    <div class="tblwrap"><table class="ltbl kak-agg"><thead><tr><th style="width:36%">MAK</th><th class="num" style="width:150px">Nilai (Rp)</th><th>Keterangan</th><th style="width:34px"></th></tr></thead><tbody>
      ${k.agg.map((a, i) => `<tr data-ai="${i}"><td><input data-ka2="mak" value="${esc(a.mak)}" placeholder="GG.2905.BMA.004.052.C"></td><td><input type="number" min="0" step="1000" data-ka2="nilai" value="${esc(a.nilai)}"></td><td><input data-ka2="ket" value="${esc(a.ket)}" placeholder="honor petugas"></td><td><button type="button" class="ib del" data-ke="aggdel" title="Hapus baris">×</button></td></tr>`).join("")
        || `<tr><td colspan="4" class="muted" style="text-align:center">Belum ada baris anggaran.</td></tr>`}</tbody></table></div>
    <div class="actions" style="justify-content:flex-start"><button class="btn sm" type="button" data-ke="aggadd">+ Baris anggaran</button></div>
    <h3 class="lp-h">5. Keluaran</h3>${ta("keluaran", 3, "Tersedianya data …")}
    <h3 class="lp-h">Tanda tangan</h3>
    <div class="grid"><div class="c6"><label>Menetapkan, Pejabat Pembuat Komitmen</label><select data-kf="ppk">${pegOpt(k.ppk)}</select><div class="lsub">${esc(pegNip(k.ppk) ? "NIP " + pegNip(k.ppk) : "")}</div></div>
      <div class="c6"><label>Pejabat Penanggung Jawab</label><select data-kf="pj">${pegOpt(k.pj)}</select><div class="lsub">${esc(pegNip(k.pj) ? "NIP " + pegNip(k.pj) : "")}</div></div>
      ${f("pjJab", "Jabatan penanggung jawab", "c6", "mis. Koordinator Fungsi Statistik Sosial")}<div class="c6 hint" style="align-self:end">Tanda tangan dibubuhkan basah setelah dicetak — dokumen tidak memuat gambar tanda tangan.</div></div>
    <div class="muted" style="font-size:12px;margin-top:10px">Tersimpan otomatis · diubah ${esc(new Date(k.diubah).toLocaleString("id-ID"))}</div>`;
  lapAcPasang(ed, LAP_AC.kak);
}

/* ---------- interaksi ---------- */
$("#kakNew").addEventListener("click", () => { const ro = $<HTMLSelectElement>("#kakRo").value; if (!ro){ toast("Ketik lalu pilih Rincian Output (RO) dulu.", "warn"); $<HTMLInputElement>("#kakRoQ").focus(); return; } if (!rbGate("kak", "create", "KAK")) return; kakOpenRo(ro); });
/** teks isian RO → kode RO: pilihan daftar, kode di awal teks (dengan / tanpa titik), atau satu-satunya RO yang cocok */
function kakRoResolve(q: string): string {
  const ros = kakRos(), t = q.trim(); if (!t) return "";
  const c = t.toUpperCase().replace(/[^0-9A-Z]/g, ""), m = ros.find(([r]) => c.startsWith(r.replace(/\./g, "")) && c.length >= r.replace(/\./g, "").length);
  if (m) return m[0];
  const hit = acSource("kakro", t); return hit.length === 1 ? hit[0].key || "" : "";
}
$("#kakRoQ").addEventListener("change", () => {
  const q = $<HTMLInputElement>("#kakRoQ"), k = q.dataset.key && q.value.startsWith(q.dataset.key) ? q.dataset.key : kakRoResolve(q.value), sel = $<HTMLSelectElement>("#kakRo");
  if (!q.value.trim()){ sel.value = ""; return; }
  if (!k){ toast("RO tidak ditemukan / lebih dari satu yang cocok — ketik lalu pilih dari daftar.", "warn"); return; }
  sel.value = k; q.value = `${k} ${roTitle(kakRos().find(([r]) => r === k)?.[1] || "")}`; sel.dispatchEvent(new Event("change", { bubbles: true }));
});
$("#kakRo").addEventListener("change", () => { const ro = $<HTMLSelectElement>("#kakRo").value, k = ro && kakDB.find(x => kakRoOf(x) === ro && x.tahun === angYear); if (k){ kakCur = k._id; renderKak(); } });
$("#kakTbl").addEventListener("click", async e => {
  const a = tg(e).closest<HTMLElement>("[data-ka]")?.dataset.ka, k = kakGet(tg(e).closest<HTMLElement>("[data-kid]")?.dataset.kid || null); if (!a || !k) return;
  if (a === "open"){ kakCur = k._id; show("kak"); requestAnimationFrame(() => $("#kakEd").scrollIntoView({ behavior: "smooth", block: "start" })); }
  if (a === "docx") await kakDownload(k, "docx");
  if (a === "prev") kakPreview(k);
  if (a === "doc") await kakDownload(k, "doc");
  if (a === "del"){ if (!confirm(`Hapus KAK "${k.judul}"?`)) return; kakDB = kakDB.filter(x => x !== k); if (kakCur === k._id) kakCur = null; kakSave(); renderKakList(); toast("KAK dihapus."); }
});
$("#kakEd").addEventListener("input", e => {
  const k = kakGet(kakCur), t = tg(e); if (!k || !kakEdit()) return;
  const kf = t.dataset.kf as keyof KakDoc | undefined;
  if (kf && kf !== "agg" && kf !== "ppk" && kf !== "pj"){ (k as unknown as Record<string, string>)[kf] = t.value; kakTouch(k); if (t instanceof HTMLTextAreaElement) t.rows = Math.min(18, Math.max(2, t.value.split("\n").length + 1)); return; }
  const ai = t.closest<HTMLElement>("[data-ai]")?.dataset.ai, f2 = t.dataset.ka2 as keyof KakAgg | undefined;
  if (ai != null && f2){ const row = k.agg[+ai]; if (!row) return; if (f2 === "nilai") row.nilai = num(t.value); else row[f2] = t.value; kakTouch(k);
    const h = [...$$("#kakEd h3.lp-h")].find(x => /Kebutuhan Anggaran/.test(x.textContent || "")); if (h) h.innerHTML = `4. Kebutuhan Anggaran <span class="muted" style="font-weight:400;font-size:13px">· total Rp ${rupiah(kakTotal(k))}</span>`; }
});
$("#kakEd").addEventListener("change", e => { const k = kakGet(kakCur), t = tg(e); if (!k || !kakEdit()) return; const kf = t.dataset.kf; if (kf === "ppk" || kf === "pj"){ k[kf] = t.value; kakTouch(k); renderKakEd(); } });
$("#kakEd").addEventListener("click", async e => {
  const k = kakGet(kakCur), b = tg(e).closest<HTMLElement>("[data-ke]"), a = b?.dataset.ke; if (!k || !a) return;
  if (a === "close"){ kakSave(); kakCur = null; renderKak(); return; }
  if (a === "docx" || a === "doc"){ kakSave(); await kakDownload(k, a); return; }
  if (a === "prev"){ kakPreview(k); return; }
  if (!kakEdit()) return;
  if (a === "save"){ kakSave(); b!.setAttribute("disabled", ""); const ok = await Remote.idle(); b!.removeAttribute("disabled");
    toast(ok ? "KAK tersimpan di server." : "Belum tersimpan — server tidak terjangkau; akan dicoba lagi otomatis.", ok ? "ok" : "err"); return; }
  if (a === "sync"){ const ro = kakRoOf(k); if (!ro) return; if (!confirm(`Isi ulang identitas dan kebutuhan anggaran dari POK RO ${ro}? Suntingan di bagian itu diganti.`)) return;
    const n = kakFromRo(ro); Object.assign(k, { roKey: n.roKey, kl: n.kl, program: n.program, aktivitas: n.aktivitas, kro: n.kro, ro: n.ro, komponen: n.komponen, aggIntro: n.aggIntro, agg: n.agg }); kakTouch(k); renderKak(); toast(`KAK diisi ulang dari RO ${ro}.`, "ok"); return; }
  if (a === "aggadd"){ k.agg.push({ mak: "GG.", nilai: 0, ket: "" }); }
  else if (a === "aggdel"){ const i = +(tg(e).closest<HTMLElement>("[data-ai]")?.dataset.ai ?? -1); k.agg.splice(i, 1); }
  else if (a === "gem"){ const s = b!.dataset.ks as "maksud" | "waktu" | "petugas" | "keluaran", lab = { maksud: "1. Maksud dan Tujuan", waktu: "2. Waktu Kegiatan", petugas: "3. Petugas", keluaran: "5. Keluaran" }[s];
    void aiGemRun(k._id + s, { jenis: "kak", bagian: lab, teks: k[s], konteks: [`Nama kegiatan: ${k.judul}`, `Aktivitas: ${k.aktivitas}`, `Rincian output: ${k.ro}`, `Komponen: ${k.komponen}`,
      s !== "waktu" ? `Waktu: ${k.waktu}` : "", s !== "petugas" ? `Petugas: ${k.petugas}` : "", `Kebutuhan anggaran: ${[k.aggIntro, ...k.agg.map(x => `${x.mak} : Rp${rupiah(num(x.nilai))} ${x.ket}`)].join("; ")}`].filter(Boolean).join("\n") }, renderKakEd); return; }
  else if (a === "gemx"){ aiGemDB.delete(k._id + b!.dataset.ks); renderKakEd(); return; }
  else if (a === "gempakai" || a === "saranins"){ const s = b!.dataset.ks as "maksud" | "waktu" | "petugas" | "keluaran", g = aiGemDB.get(k._id + s); if (!g) return;
    const baru = a === "gempakai" ? g.versi : g.items?.[+(b!.dataset.si ?? -1)]?.contoh; if (!baru) return;
    kakUndo.set(k._id + s, k[s]); k[s] = a === "gempakai" ? baru : aiSisip(k[s], baru); if (a === "gempakai") aiGemDB.delete(k._id + s);
    toast(a === "gempakai" ? "Bagian diganti versi Gemini — periksa lagi; Urungkan bila tidak sesuai." : "Contoh disisipkan di akhir bagian — sesuaikan bagian [ … ]; Urungkan bila tidak sesuai.", "ok"); }
  else if (a === "undo"){ const s = b!.dataset.ks as "maksud" | "waktu" | "petugas" | "keluaran", v = kakUndo.get(k._id + s); if (v == null) return; k[s] = v; kakUndo.delete(k._id + s); }
  else return;
  kakTouch(k); renderKakEd();
});

/* ---------- .docx dari template ---------- */
const kakParas = (s: string): string[] => String(s || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
async function buildKak(k: KakDoc): Promise<Blob> {
  const zip = await JSZip.loadAsync(tplOf("kak"), { base64: true });
  const doc = new DOMParser().parseFromString(await zip.file("word/document.xml")!.async("string"), "application/xml");
  const body = doc.getElementsByTagNameNS(WNS, "body")[0], tbls = kids(body, "tbl");
  if (tbls.length < 2) throw new Error("template KAK tidak sesuai (butuh tabel identitas & tanda tangan)");
  const [tId, tSig] = [tbls[0], tbls[tbls.length - 1]], P = (): Element[] => kids(body, "p");
  /* judul */
  const pT = P().find(p => /^KERANGKA ACUAN KERJA/i.test(cellText(p))); if (pT) lapFillP(doc, pT, [{ t: `KERANGKA ACUAN KERJA\nTAHUN ANGGARAN ${k.tahun}` }]);
  /* tabel identitas: kolom kanan ": …" */
  [k.kl, k.program, k.aktivitas, k.kro, k.ro, k.komponen, k.judul].forEach((v, i) => { const tr = kids(tId, "tr")[i], c = tr && kids(tr, "tc")[1]; if (c) lapFillCell(doc, c, ": " + v); });
  /* bagian bernomor: isi di antara judul bagian diganti; cetakan paragraf isi & butir diambil dari template */
  const heads = KAK_HEADS.map(h => P().find(p => cellText(p).replace(/\s+/g, " ").trim().toLowerCase() === h.toLowerCase()) || null);
  if (heads.some(h => !h)) throw new Error("judul bagian KAK di template tidak lengkap: " + KAK_HEADS.filter((_, i) => !heads[i]).join(", "));
  const isNum = (p: Element): boolean => !!kids(kids(p, "pPr")[0] || p, "numPr").length;
  const between = (a: Element, stop: Element | null): Element[] => { const o: Element[] = []; for (let x = a.nextSibling; x && x !== stop; x = x.nextSibling) if (isEl(x) && x.localName === "p") o.push(x); return o; };
  const sec0 = between(heads[0]!, heads[1]), secAgg = between(heads[3]!, heads[4]);
  const protoIsi = (sec0.find(p => cellText(p) && !isNum(p)) || sec0[0]).cloneNode(true) as Element;
  const protoBul = (secAgg.find(p => isNum(p) && cellText(p)) || protoIsi).cloneNode(true) as Element;
  const mk = (proto: Element, text: string): Element => { const p = proto.cloneNode(true) as Element; lapFillP(doc, p, [{ t: text }]); return p; };
  const content: Element[][] = [kakParas(k.maksud).map(t => mk(protoIsi, t)), kakParas(k.waktu).map(t => mk(protoIsi, t)), kakParas(k.petugas).map(t => mk(protoIsi, t)),
    [...kakParas(k.aggIntro).map(t => mk(protoIsi, t)), ...k.agg.filter(a => a.mak.trim() || num(a.nilai)).map(a => mk(protoBul, `${a.mak.trim()} : Rp${rupiah(num(a.nilai))}${a.ket.trim() ? " " + a.ket.trim() : ""}.`))],
    kakParas(k.keluaran).map(t => mk(protoIsi, t))];
  heads.forEach((h, i) => {
    const stop = i < heads.length - 1 ? heads[i + 1] : tSig;
    for (const p of between(h!, stop)) if (cellText(p) || isNum(p) || i < heads.length - 1) p.parentNode!.removeChild(p);   // bagian terakhir: baris kosong sebelum tanda tangan tetap
    let after: Element = h!; for (const p of content[i]){ after.parentNode!.insertBefore(p, after.nextSibling); after = p; }
    if (!content[i].length){ const p = mk(protoIsi, ""); h!.parentNode!.insertBefore(p, h!.nextSibling); }
  });
  /* tanda tangan: dua baris teks terakhir tiap kolom = nama & NIP; kolom kanan baris ke-2 = jabatan penanggung jawab */
  const sigCells = kids(kids(tSig, "tr")[0], "tc"), nm = (c: string): string => String(pegMap()[c]?.nama || ""), nip = (c: string): string => pegNip(c) ? "NIP " + pegNip(c) : "NIP ";
  const fillSig = (tc: Element | undefined, name: string, nipT: string, jab?: string): void => { if (!tc) return; const ps = kids(tc, "p").filter(p => cellText(p));
    if (ps.length >= 2){ lapFillP(doc, ps[ps.length - 2], [{ t: name || "( ……………………………… )" }]); lapFillP(doc, ps[ps.length - 1], [{ t: nipT }]); }
    if (jab != null && ps.length >= 4) lapFillP(doc, ps[1], [{ t: jab }]); };
  fillSig(sigCells[0], nm(k.ppk), nip(k.ppk)); fillSig(sigCells[1], nm(k.pj), nip(k.pj), k.pjJab.trim() || undefined);
  a4Fit(doc, await a4Hdr(zip)); zip.file("word/document.xml", xmlOut(doc));
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
/* ---------- .doc (HTML yang dibuka Word) — bentuk & urutan sama, tanpa kop gambar ---------- */
function buildKakDoc(k: KakDoc): Blob {
  const e = (s: string): string => esc(s), ps = (s: string): string => kakParas(s).map(t => `<p class=isi>${e(t)}</p>`).join("") || "<p class=isi>&nbsp;</p>";
  const idr = [["KEMENTERIAN NEGARA/LEMBAGA", k.kl], ["PROGRAM", k.program], ["AKTIVITAS", k.aktivitas], ["KLASIFIKASI RINCIAN OUTPUT", k.kro], ["RINCIAN OUTPUT", k.ro], ["KOMPONEN", k.komponen], ["NAMA KEGIATAN", k.judul]];
  const sig = (jab1: string, jab2: string, c: string): string => `<td style="width:50%;vertical-align:top"><p>${e(jab1)}</p><p>${e(jab2)}</p><p>&nbsp;</p><p>&nbsp;</p><p>&nbsp;</p><p>${e(String(pegMap()[c]?.nama || "( ……………………………… )"))}</p><p>${e(pegNip(c) ? "NIP " + pegNip(c) : "NIP")}</p></td>`;
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>KAK ${e(k.judul)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>@page{size:A4 portrait;margin:1.27cm}@page Section1{size:210mm 297mm;mso-page-orientation:portrait;margin:12.7mm 12.7mm 12.7mm 12.7mm}div.Section1{page:Section1}table{width:100%;max-width:170mm;table-layout:fixed;border-collapse:collapse}body{font-family:"Times New Roman",serif;font-size:12pt}
p{margin:0}p.isi{text-align:justify;line-height:150%;margin-left:.5in}h2{font-size:12pt;font-weight:bold;margin:12pt 0 0;line-height:150%}
table.id td{font-size:12pt;padding:1pt 4pt;vertical-align:top}table.sig{margin-left:.5in;margin-top:18pt}table.sig td{font-size:12pt}</style></head>
<body><div class=Section1><p align=center>KERANGKA ACUAN KERJA<br>TAHUN ANGGARAN ${e(k.tahun)}</p><p>&nbsp;</p>
<table class=id style="border-collapse:collapse;width:100%">${idr.map(([a, b]) => `<tr><td style="width:50%">${a}</td><td>: ${e(b)}</td></tr>`).join("")}</table><p>&nbsp;</p>
<h2>1.&nbsp;&nbsp;Maksud dan Tujuan</h2>${ps(k.maksud)}<h2>2.&nbsp;&nbsp;Waktu Kegiatan</h2>${ps(k.waktu)}<h2>3.&nbsp;&nbsp;Petugas</h2>${ps(k.petugas)}
<h2>4.&nbsp;&nbsp;Kebutuhan Anggaran</h2>${ps(k.aggIntro)}<ol type=a style="margin-left:.75in">${k.agg.filter(a => a.mak.trim() || num(a.nilai)).map(a => `<li style="text-align:justify;line-height:150%">${e(a.mak.trim())} : Rp${rupiah(num(a.nilai))}${a.ket.trim() ? " " + e(a.ket.trim()) : ""}.</li>`).join("")}</ol>
<h2>5.&nbsp;&nbsp;Keluaran</h2>${ps(k.keluaran)}
<table class=sig style="width:90%"><tr>${sig("Menetapkan,", "Pejabat Pembuat Komitmen", k.ppk)}${sig("Pejabat Penanggung Jawab", k.pjJab || "", k.pj)}</tr></table></div></body></html>`;
  return new Blob(["﻿", html], { type: "application/msword" });
}
/** pratinjau .docx KAK (sama dengan unduhan .docx) */
function kakPreview(k: KakDoc): void { kakSave(); openDocPreview(`Pratinjau · KAK ${k.judul}`, () => buildKak(k), kakFile(k, "docx")); }
const kakFile = (k: KakDoc, ext: string): string => `KAK ${k.judul || "kegiatan"} ${k.tahun}`.replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150) + "." + ext;
async function kakDownload(k: KakDoc, fmt: "docx" | "doc"): Promise<void> {
  try{ download(fmt === "docx" ? await buildKak(k) : buildKakDoc(k), kakFile(k, fmt)); toast(`KAK diunduh (.${fmt}).`, "ok"); }
  catch(err){ console.error(err); toast("Gagal membuat KAK: " + (err as Error).message, "err"); }
}
