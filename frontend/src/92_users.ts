/* ================= AKUN & HAK AKSES (RBAC) =================
   Server menyisipkan user yang login (__GC_USER). Menu yang tidak diizinkan dibuang dari bilah samping,
   show() menolak membukanya, dan Manajemen User (khusus Admin) mengatur akun lewat /api/users. */
interface FiturDef { v: string; n: string; grp: string }
/** daftar fitur = tombol menu di bilah samping (dibaca sebelum menu dipangkas), kecuali Beranda & Manajemen User */
const FITUR: FiturDef[] = $$("nav button[data-v]").filter(b => b.dataset.v !== "home" && b.dataset.v !== "users").map(b => ({ v: b.dataset.v || "", n: b.dataset.title || b.querySelector("span")?.textContent || "",
  grp: b.closest(".navgroup")?.querySelector(".grp span")?.textContent || "Lainnya" }));
const fiturNama = (v: string): string => FITUR.find(f => f.v === v)?.n || v;

/* menu dinamis: buang yang tidak boleh dibuka, lalu grup yang jadi kosong */
$$("nav button[data-v]").forEach(b => { if (!can(b.dataset.v || "")) b.remove(); });
$$("nav .navgroup").forEach(g => { if (!g.querySelector("button[data-v]")) g.remove(); });
$$("[data-go]").forEach(b => { const go = b.dataset.go || ""; if (FITUR.some(f => f.v === go) && !can(go)) b.remove(); });
$("#suName").textContent = GC_USER.username; $("#suRole").textContent = GC_USER.role;

async function gcApi<T = { ok?: boolean }>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401){ gcToLogin(); throw new Error("Sesi berakhir"); }
  const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
$("#suOut").onclick = async () => { if (!confirm(`Keluar dari akun ${GC_USER.username}?`)) return; try{ await fetch("api/logout", { method: "POST" }); }catch(e){} gcToLogin(); };

/* ---------- ganti password sendiri ---------- */
const dPw = $<HTMLDialogElement>("#dPw");
$("#suPw").onclick = () => { $("#pwOld").value = $("#pwNew").value = $("#pwNew2").value = ""; dPw.showModal(); $("#pwOld").focus(); };
$("#pwCancel").onclick = () => dPw.close();
$("#pwForm").addEventListener("submit", async e => { e.preventDefault();
  const baru = $("#pwNew").value; if (baru.length < 4) return toast("Password baru minimal 4 karakter.", "warn"); if (baru !== $("#pwNew2").value) return toast("Ulangan password baru tidak sama.", "warn");
  try{ await gcApi("api/password", "POST", { lama: $("#pwOld").value, baru }); dPw.close(); toast("Password diganti.", "ok"); }catch(x){ toast((x as Error).message, "err"); } });

/* ---------- matriks hak: menu × aksi, dengan templat per peran ---------- */
const RB_AKSI: [RbAksi, string, string][] = [["view", "Lihat", "L"], ["create", "Buat", "B"], ["edit", "Ubah", "U"], ["approve", "Setujui / Kunci", "S"], ["export", "Ekspor", "E"]];
const RB_ROLE: [GcRole, string][] = [["Admin", "Admin"], ["PPK", "PPK / Bendahara"], ["Pengawas", "Pengawas (PML)"], ["Petugas", "Petugas (PCL)"], ["User", "Kustom"]];
const rbRoleNama = (r: string): string => RB_ROLE.find(x => x[0] === r)?.[1] || r;
const RB_ST = ["form", "mass", "list"], RB_ANG = ["rab", "dukman", "rablist", "honor", "rpd", "tup", "up", "revisi", "nomor", "spj"], RB_DB = ["peg", "ref", "arsip", "pok"];
/** templat hak per peran (Admin selalu semua; Kustom = diatur sendiri) */
function rbPreset(role: GcRole, v: string): RbAksi[] {
  const ALL: RbAksi[] = ["view", "create", "edit", "approve", "export"];
  if (role === "PPK") return RB_ANG.includes(v) || v === "kak" || v === "dhadir" || v === "undangan" || v === "linstr" || v === "lpel" ? ALL : RB_ST.includes(v) || v === "lapdin" ? ["view", "approve", "export"] : v === "lapdaftar" || RB_DB.includes(v) ? ["view", "export"] : [];
  if (role === "Pengawas") return RB_ST.includes(v) || v === "kak" || v === "dhadir" || v === "undangan" || v === "linstr" || v === "lpel" ? ["view", "create", "edit", "export"] : v === "lapdin" ? ["view", "create", "edit", "approve", "export"] : v === "lapdaftar" || v === "rab" || v === "dukman" || v === "rablist" ? ["view", "export"] : RB_DB.includes(v) ? ["view"] : [];
  if (role === "Petugas") return v === "lapdin" ? ["view", "create", "edit", "export"] : v === "list" || v === "lapdaftar" ? ["view", "export"] : [];
  return [];
}
/** hak tersimpan → himpunan "menu:aksi" (kode menu tanpa aksi = semua aksi) */
const rbSet = (f: string[]): Set<string> => new Set(f.flatMap(x => x.includes(":") ? [x] : RB_AKSI.map(([a]) => `${x}:${a}`)));
function rbRingkas(u: GcUser): string {
  if (u.role === "Admin") return `<span class="muted">Semua menu & aksi</span>`;
  const S = rbSet(u.fitur), mods = FITUR.filter(f => S.has(f.v + ":view"));
  return mods.length ? `<div class="usr-f">${mods.map(f => `<span class="tag" title="${esc(RB_AKSI.filter(([a]) => S.has(f.v + ":" + a)).map(x => x[1]).join(", "))}">${esc(f.n)} <small>${RB_AKSI.filter(([a]) => S.has(f.v + ":" + a)).map(x => x[2]).join("")}</small></span>`).join("")}</div>` : `<span class="muted">Hanya Beranda</span>`;
}

/* ---------- Manajemen User (Admin) ---------- */
let usrList: GcUser[] = [], usrEdit: string | null = null;
/* ---------- asisten Gemini (Admin): key hanya disimpan di server ---------- */
async function renderAi(): Promise<void> {
  try{ const s = await gcApi<{ aktif: boolean; model: string; sumber: string }>("api/ai/status");
    $("#aiModel").placeholder = (s.model || "gemini-flash-latest") + " (kosongkan = bawaan)"; $("#aiKey").value = "";
    $("#aiInfo").innerHTML = s.aktif ? `<span class="tag ok">aktif</span> model <b>${esc(s.model)}</b>${s.sumber === "env" ? " · key dari variabel lingkungan sistem GEMINI_API_KEY (ubah di server, tidak bisa dari sini)" : " · key tersimpan di berkas <code>.env</code> server (GEMINI_API_KEY)"}` : `<span class="tag warn">belum aktif</span> isi API key dari Google AI Studio (aistudio.google.com) lalu Simpan.`;
    $("#aiDel").hidden = !s.aktif || s.sumber === "env"; $<HTMLButtonElement>("#aiSave").disabled = s.sumber === "env"; $<HTMLInputElement>("#aiKey").disabled = s.sumber === "env"; }
  catch(e){ $("#aiInfo").textContent = "Status asisten tidak terbaca: " + (e as Error).message; }
}
$("#aiSave").onclick = async () => { try{ await gcApi("api/ai/key", "PUT", { key: $("#aiKey").value.trim(), model: $("#aiModel").value.trim() }); toast("Pengaturan Gemini disimpan.", "ok"); lapAi = null; renderAi(); }catch(x){ toast((x as Error).message, "err"); } };
$("#aiDel").onclick = async () => { if (!confirm("Matikan asisten Gemini dan hapus GEMINI_API_KEY dari berkas .env server?")) return; try{ await gcApi("api/ai/key", "DELETE"); toast("Asisten Gemini dimatikan.", "ok"); lapAi = null; renderAi(); }catch(x){ toast((x as Error).message, "err"); } };
async function renderUsers(): Promise<void> {
  if (!isAdmin) return;
  renderWp(); void renderAi();
  try{ usrList = await gcApi<GcUser[]>("api/users"); }catch(e){ toast("Daftar user gagal dimuat: " + (e as Error).message, "err"); return; }
  $("#usrBody").innerHTML = usrList.map((u, i) => `<tr data-usr="${esc(u.username)}"><td class="muted">${i + 1}</td><td><b>${esc(u.username)}</b>${u.username.toLowerCase() === GC_USER.username.toLowerCase() ? ` <span class="tag">Anda</span>` : ""}</td>
    <td><span class="tag ${u.role === "Admin" ? "ok" : ""}">${esc(rbRoleNama(u.role))}</span></td>
    <td>${rbRingkas(u)}</td>
    <td class="muted" style="font-size:12.5px">${esc(u.diubah || "")}</td>
    <td class="acts"><button class="btn sm" type="button" data-ua="edit">Ubah</button> <button class="btn sm del" type="button" data-ua="del">Hapus</button></td></tr>`).join("");
}
/** matriks: baris = menu (dikelompokkan), kolom = aksi */
function usrFiturHtml(sel: Set<string>): string {
  const grp = [...new Set(FITUR.map(f => f.grp))];
  return `<table class="rb-mx"><thead><tr><th>Menu</th>${RB_AKSI.map(([a, n]) => `<th><button type="button" class="lnk" data-rbcol="${a}" title="Centang / lepas satu kolom">${n}</button></th>`).join("")}</tr></thead><tbody>${grp.map(g => `<tr class="rb-g"><th colspan="${RB_AKSI.length + 1}">${esc(g)}</th></tr>` + FITUR.filter(f => f.grp === g).map(f =>
    `<tr><td>${esc(f.n)}</td>${RB_AKSI.map(([a, n]) => `<td><input type="checkbox" data-m="${esc(f.v)}" data-a="${a}" aria-label="${esc(f.n)}: ${n}" ${sel.has(f.v + ":" + a) ? "checked" : ""}></td>`).join("")}</tr>`).join("")).join("")}</tbody></table>`;
}
const usrMx = (): string[] => $$<HTMLInputElement>("#usrFitur input[data-m]:checked").map(c => `${c.dataset.m}:${c.dataset.a}`);
function usrApplyPreset(role: GcRole): void { for (const c of $$<HTMLInputElement>("#usrFitur input[data-m]")) c.checked = rbPreset(role, c.dataset.m || "").includes(c.dataset.a as RbAksi); }
function usrRoleSync(): void { const r = $<HTMLSelectElement>("#usrRole").value as GcRole, adm = r === "Admin"; $("#usrFitur").classList.toggle("all", adm);
  $("#usrHint").textContent = adm ? "Admin bisa membuka semua menu, melakukan semua aksi, dan mengelola user."
    : r === "User" ? "Kustom: centang sendiri hak tiap menu. Beranda selalu bisa dibuka."
    : `Templat ${rbRoleNama(r)} sudah dicentang — boleh disesuaikan. Hak Buat/Ubah/Setujui/Ekspor otomatis ikut mencentang Lihat.`; }
/* centang aksi apa pun → Lihat ikut; lepas Lihat → semua aksi menu itu lepas; sentuh matriks → peran menjadi Kustom bila beda dari templat */
$("#usrFitur").addEventListener("change", e => { const c = tg(e) as HTMLInputElement, m = c.dataset.m; if (!m) return;
  const row = $$<HTMLInputElement>(`#usrFitur input[data-m="${m}"]`);
  if (c.dataset.a === "view" && !c.checked) row.forEach(x => x.checked = false);
  else if (c.checked) row.find(x => x.dataset.a === "view")!.checked = true;
  const r = $<HTMLSelectElement>("#usrRole").value as GcRole;
  if (r !== "Admin" && r !== "User" && $$<HTMLInputElement>("#usrFitur input[data-m]").some(x => x.checked !== rbPreset(r, x.dataset.m || "").includes(x.dataset.a as RbAksi))){ $<HTMLSelectElement>("#usrRole").value = "User"; usrRoleSync(); } });
$("#usrFitur").addEventListener("click", e => { const a = tg(e).closest<HTMLElement>("[data-rbcol]")?.dataset.rbcol; if (!a) return;
  const col = $$<HTMLInputElement>(`#usrFitur input[data-a="${a}"]`), on = !col.every(x => x.checked);
  col.forEach(x => { x.checked = on; x.dispatchEvent(new Event("change", { bubbles: true })); }); });
function usrOpen(u: GcUser | null): void {
  usrEdit = u ? u.username : null; $("#usrH").textContent = u ? `Ubah user ${u.username}` : "Tambah user";
  $("#usrName").value = u?.username || ""; $("#usrName").disabled = !!u; $("#usrPass").value = ""; $("#usrPass").placeholder = u ? "kosongkan bila tidak diganti" : "minimal 4 karakter";
  $<HTMLSelectElement>("#usrRole").innerHTML = RB_ROLE.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join("");
  $<HTMLSelectElement>("#usrRole").value = u?.role || "Petugas"; $("#usrFitur").innerHTML = usrFiturHtml(rbSet(u?.fitur || [])); if (!u) usrApplyPreset("Petugas"); usrRoleSync();
  $<HTMLDialogElement>("#dUser").showModal(); (u ? $("#usrPass") : $("#usrName")).focus();
}
$("#usrAdd").onclick = () => usrOpen(null);
$("#usrCancel").onclick = () => $<HTMLDialogElement>("#dUser").close();
$("#usrRole").onchange = () => { const r = $<HTMLSelectElement>("#usrRole").value as GcRole; if (r !== "Admin" && r !== "User") usrApplyPreset(r); usrRoleSync(); };
$("#usrAll").onclick = () => { $$<HTMLInputElement>("#usrFitur input").forEach(c => c.checked = true); if ($<HTMLSelectElement>("#usrRole").value !== "Admin"){ $<HTMLSelectElement>("#usrRole").value = "User"; usrRoleSync(); } };
$("#usrNone").onclick = () => { $$<HTMLInputElement>("#usrFitur input").forEach(c => c.checked = false); if ($<HTMLSelectElement>("#usrRole").value !== "Admin"){ $<HTMLSelectElement>("#usrRole").value = "User"; usrRoleSync(); } };
$("#usrForm").addEventListener("submit", async e => { e.preventDefault();
  const username = $("#usrName").value.trim(), password = $("#usrPass").value, role = $<HTMLSelectElement>("#usrRole").value, fitur = role === "Admin" ? [] : usrMx();
  if (!usrEdit && !/^[A-Za-z0-9._-]{3,32}$/.test(username)) return toast("Username 3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.", "warn");
  if ((!usrEdit || password) && password.length < 4) return toast("Password minimal 4 karakter.", "warn");
  try{
    if (usrEdit) await gcApi("api/users/" + encodeURIComponent(usrEdit), "PUT", { role, fitur, password });
    else await gcApi("api/users", "POST", { username, password, role, fitur });
    $<HTMLDialogElement>("#dUser").close(); toast(usrEdit ? `User ${usrEdit} diperbarui — berlaku saat ia memuat ulang halaman.` : `User ${username} ditambahkan.`, "ok"); renderUsers();
  }catch(x){ toast((x as Error).message, "err"); } });
$("#usrBody").addEventListener("click", async e => {
  const b = tg(e).closest<HTMLElement>("[data-ua]"), name = b?.closest<HTMLElement>("[data-usr]")?.dataset.usr, u = usrList.find(x => x.username === name); if (!b || !u) return;
  if (b.dataset.ua === "edit") return usrOpen(u);
  if (!confirm(`Hapus user ${u.username}? Ia langsung tidak bisa masuk lagi.`)) return;
  try{ await gcApi("api/users/" + encodeURIComponent(u.username), "DELETE"); toast(`User ${u.username} dihapus.`, "ok"); renderUsers(); }catch(x){ toast((x as Error).message, "err"); } });

/* ---------- Wallpaper halaman login (Admin) ----------
   Disimpan di server (tabel berkas), dibaca halaman login lewat /api/wallpaper. Gambar besar diperkecil di browser dulu;
   warna aksen (tombol Masuk) diambil dari warna paling menonjol di gambar, lalu digelapkan agar teks putih tetap terbaca. */
interface WpInfo { ada: boolean; accent?: string | null; v?: string }
const WP_TYPES = /^image\/(jpeg|png|webp)$/;
async function renderWp(): Promise<void> {
  if (!isAdmin) return;
  let w: WpInfo = { ada: false };
  try{ const r = await fetch("api/wallpaper/info"); if (r.ok) w = await r.json() as WpInfo; }catch(e){ /* tetap tampil sebagai bawaan */ }
  const prev = $<HTMLElement>("#wpPrev"), url = w.ada ? new URL("api/wallpaper?v=" + encodeURIComponent(w.v || ""), location.href).href : "";
  prev.classList.toggle("has", w.ada);
  prev.style.setProperty("--wp-img", url ? `url("${url}")` : "none");
  prev.style.setProperty("--wp-accent", w.accent || "var(--accent)");
  $<HTMLButtonElement>("#wpDel").disabled = !w.ada;
  $("#wpMeta").innerHTML = w.ada
    ? `<p><b>Wallpaper terpasang.</b> Pengguna melihatnya saat membuka halaman login.</p><p class="wp-sw"><i style="background:${esc(w.accent || "var(--accent)")}"></i>Warna tombol Masuk: <b>${esc(w.accent || "warna aplikasi")}</b></p><p class="muted">Unggah gambar lain untuk mengganti, atau <b>Pakai bawaan</b> untuk kembali ke latar pastel.</p>`
    : `<p><b>Memakai latar bawaan</b> — gradasi pastel dengan warna aplikasi.</p><p class="muted">Gambar mendatar (lanskap) minimal 1600 px lebar terlihat paling baik.</p>`;
}
/** warna paling menonjol (jenuh & sering muncul) di gambar, digelapkan sampai kontras dengan teks putih ≥ 4,5 : 1 */
function wpAccent(src: CanvasImageSource): string | null {
  const N = 48, c = document.createElement("canvas"); c.width = c.height = N;
  const x = c.getContext("2d", { willReadFrequently: true }); if (!x) return null;
  x.drawImage(src, 0, 0, N, N);
  /* bobot memakai kroma (cerahnya warna): area pucat yang luas tidak boleh "mengencerkan" warna yang paling hidup */
  const d = x.getImageData(0, 0, N, N).data, bins = Array.from({ length: 24 }, () => ({ w: 0, cw: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < d.length; i += 4){
    if (d[i + 3] < 128) continue;
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    const ch = mx - mn;
    if (ch < .22 || l < .15 || l > .88) continue;
    let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; h = (h * 60 + 360) % 360;
    const k = bins[Math.floor(h / 15) % 24], cw = ch ** 4; k.w += ch * ch; k.cw += cw; k.r += d[i] * cw; k.g += d[i + 1] * cw; k.b += d[i + 2] * cw;
  }
  const best = bins.reduce((a, z) => z.w > a.w ? z : a); if (best.w < 2) return null;   // gambar hampir tanpa warna → pakai warna aplikasi
  let rgb = [best.r / best.cw, best.g / best.cw, best.b / best.cw];
  const lum = (v: number[]) => v.map(u => { u /= 255; return u <= .03928 ? u / 12.92 : ((u + .055) / 1.055) ** 2.4; }).reduce((s0, u, i) => s0 + u * [.2126, .7152, .0722][i], 0);
  for (let n = 0; n < 40 && 1.05 / (lum(rgb) + .05) < 4.5; n++) rgb = rgb.map(u => u * .93);
  return "#" + rgb.map(u => Math.round(Math.max(0, Math.min(255, u))).toString(16).padStart(2, "0")).join("");
}
/** perkecil bila lebih dari 2400 px atau 1,5 MB (WebP, atau JPEG bila browser tak bisa membuat WebP) */
async function wpPrepare(f: File): Promise<{ blob: Blob; accent: string | null }> {
  const bmp = await createImageBitmap(f), sc = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), accent = wpAccent(bmp);
  if (sc === 1 && f.size <= 1.5 * 1048576){ bmp.close(); return { blob: f, accent }; }
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const enc = (t: string, qv: number) => new Promise<Blob | null>(ok => c.toBlob(ok, t, qv));
  let blob = await enc("image/webp", .88); if (!blob || blob.type !== "image/webp") blob = await enc("image/jpeg", .86);
  if (!blob) throw new Error("gambar tidak bisa diproses");
  return { blob, accent };
}
$("#wpFile").addEventListener("change", async e => {
  const inp = tg(e), f = inp.files?.[0]; inp.value = ""; if (!f) return;
  if (!WP_TYPES.test(f.type)) return toast("Pilih gambar JPEG, PNG, atau WebP.", "warn");
  try{
    toast("Mengunggah wallpaper…", "info");
    const { blob, accent } = await wpPrepare(f);
    if (blob.size > 8 * 1048576) throw new Error("gambar masih lebih dari 8 MB setelah diperkecil");
    const r = await fetch("api/wallpaper" + (accent ? "?accent=" + encodeURIComponent(accent) : ""), { method: "PUT", headers: { "Content-Type": blob.type || f.type }, body: blob });
    if (r.status === 401){ gcToLogin(); return; }
    const j = await r.json().catch(() => ({})) as { error?: string };
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    toast("Wallpaper halaman login diganti.", "ok"); renderWp();
  }catch(x){ toast("Wallpaper gagal diunggah: " + (x as Error).message, "err"); }
});
$("#wpDel").onclick = async () => {
  if (!confirm("Hapus wallpaper dan kembali ke latar bawaan halaman login?")) return;
  try{ await gcApi("api/wallpaper", "DELETE"); toast("Halaman login kembali memakai latar bawaan.", "ok"); renderWp(); }catch(x){ toast((x as Error).message, "err"); }
};
