"use strict";
/* Back end GrandCodex — tanpa dependensi (Node ≥ 22.13: node:http + node:sqlite).
     GET    /api/seed.js    data bawaan + template .docx/.xlsx dari database/seed/{master,output,template}/ (SEED, TEMPLATE_DEFAULT, TEMPLATE_RB_DEFAULT, TUPREQ_TPL, LAPDIN_TPL, LAPDIN_KOL_TPL, KAK_TPL, DHADIR_TPL, UNDANGAN_TPL, INSTR_TPL, LPEL_TPL)
     GET    /api/state.js   isi basis data saat ini sebagai skrip (__GC_STATE: kunci → teks JSON)
     GET    /api/kv         semua kunci → nilai (JSON)
     GET    /api/kv/<kunci> satu nilai
     PUT    /api/kv/<kunci> simpan (isi: JSON)
     DELETE /api/kv/<kunci> hapus
     POST   /api/login      { username, password } → kuki sesi gc_sid        POST /api/logout        GET /api/me
     POST   /api/password   { lama, baru } ganti password sendiri
     GET/POST /api/users, PUT/DELETE /api/users/<username>   kelola user (khusus Admin)
     GET    /api/wallpaper        gambar latar halaman login (terbuka, tanpa login)   GET /api/wallpaper/info → { ada, accent, v }
     PUT    /api/wallpaper?accent=%23rrggbb   unggah gambar (isi: JPEG/PNG/WebP mentah, maks. 8 MB) · DELETE /api/wallpaper   (khusus Admin)
     GET /api/ai/status · PUT|DELETE /api/ai/key (Admin) · POST /api/ai/gemini (versi rapi + saran)   asisten penulisan Gemini (key hanya di server)
     GET|PUT|DELETE /api/foto/lapdin-<laporan>-<foto>   foto dokumentasi laporan perjalanan dinas (JPEG/PNG/WebP mentah, maks. 6 MB; perlu login)
     selain itu             berkas front end (frontend/public/: login.html, index.html, css/, js/, vendor/, fonts/, assets/)
   Semua data (/api/seed.js, /api/state.js, /api/kv) dan index.html hanya untuk yang sudah login; akun awal: admin / admin.
   Lingkungan: PORT (3000), HOST (127.0.0.1; pakai 0.0.0.0 agar bisa diakses dari jaringan), GC_DB (lokasi berkas .db),
     GEMINI_API_KEY / GEMINI_MODEL (asisten Gemini), GC_ENV (lokasi berkas .env; bawaan <root>/.env — dibaca saat start, tidak menimpa variabel sistem) */
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), zlib = require("node:zlib");
/* node:sqlite masih "experimental" di Node 22 — sembunyikan peringatan itu saja, peringatan lain tetap tampil */
const emitWarning = process.emitWarning;
process.emitWarning = (w, ...a) => { if (!/SQLite is an experimental feature/.test(String(w?.message ?? w))) emitWarning.call(process, w, ...a); };
const { DatabaseSync } = require("node:sqlite");

const ROOT = path.resolve(__dirname, "../.."), FRONT = path.join(ROOT, "frontend", "public"), DBDIR = path.join(ROOT, "database");
/* ---------- .env (opsional, root proyek; lokasi lain lewat GC_ENV): KUNCI=nilai per baris, # komentar.
   Variabel lingkungan proses yang sudah ada TIDAK ditimpa (lingkungan sistem menang atas .env). ---------- */
const ENV_FILE = process.env.GC_ENV || path.join(ROOT, ".env"), ENV_SISTEM = new Set(Object.keys(process.env));
function envParse(t){ const o = {};
  for (const l of String(t).split(/\r?\n/)){ if (/^\s*(#|$)/.test(l)) continue; const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(l); if (!m) continue;
    let v = m[2]; if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1); else v = v.replace(/\s+#.*$/, ""); o[m[1]] = v; }
  return o; }
try{ for (const [k, v] of Object.entries(envParse(fs.readFileSync(ENV_FILE, "utf8")))) if (!ENV_SISTEM.has(k)) process.env[k] = v; }catch(e){ if (e.code !== "ENOENT") console.warn("Gagal membaca " + ENV_FILE + ": " + e.message); }
/** tulis (v = teks) / hapus (v = null) satu kunci di .env — baris & komentar lain tetap; berkas hanya bisa dibaca pemilik (600) */
function envSet(k, v){
  let t = ""; try{ t = fs.readFileSync(ENV_FILE, "utf8"); }catch(e){ if (e.code !== "ENOENT") throw e; }
  const ls = t.split(/\r?\n/); if (ls.length && ls[ls.length - 1] === "") ls.pop();
  const re = new RegExp(`^\\s*(?:export\\s+)?${k}\\s*=`), i = ls.findIndex(l => re.test(l));
  const baris = v == null ? null : `${k}=${/[\s#"']/.test(v) ? JSON.stringify(v) : v}`;
  if (baris == null){ if (i >= 0) ls.splice(i, 1); } else if (i >= 0) ls[i] = baris; else ls.push(baris);
  fs.writeFileSync(ENV_FILE, ls.length ? ls.join("\n") + "\n" : "", { mode: 0o600 }); try{ fs.chmodSync(ENV_FILE, 0o600); }catch(e){}
  if (v == null) delete process.env[k]; else process.env[k] = v;
}
const PORT = Number(process.env.PORT) || 3000, HOST = process.env.HOST || "127.0.0.1";
const DB_FILE = process.env.GC_DB || path.join(DBDIR, "grandcodex.db");
const MAX_BODY = 64 * 1024 * 1024;   // template .docx & POK disimpan sebagai JSON, bisa beberapa MB

/* ---------- basis data: tiga tabel menurut kategori ---------- */
const TABLES = ["master", "output", "pengaturan"];
const MASTER = /^st\.(pegawai|kampung|tarif|kode|pok\.[\w.\-]+|pokYears|template|templateRB|rekening|ptkp|suratFmt)$/;
const OUTPUT = /^st\.(records|rincian|massRows|massCommon|honor|surat|spj|(rab|rpd|rpdKet|rpdSup|rpdFin|tup|up|revisi|lapdin)(\.[\w.\-]+)?|tr\.[\w.\-]+)$/;
const tableOf = key => MASTER.test(key) ? "master" : OUTPUT.test(key) ? "output" : "pengaturan";

const db = new DatabaseSync(DB_FILE);
db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
/* migrasi: tabel users lama hanya mengenal role Admin / User → susun ulang dengan role PPK, Pengawas, Petugas (sebelum schema.sql) */
{ const u = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  if (u && /role IN \('Admin', 'User'\)/.test(u.sql)){
    const bak = DB_FILE.replace(/\.db$/, "") + ".cadangan-sebelum-rbac.db";
    if (DB_FILE !== ":memory:" && !fs.existsSync(bak)){ db.prepare("VACUUM INTO ?").run(bak); console.log("Cadangan sebelum migrasi hak akses: " + bak); }
    db.exec("BEGIN; ALTER TABLE users RENAME TO users_lama_rbac;");
    db.exec(fs.readFileSync(path.join(DBDIR, "schema.sql"), "utf8").match(/CREATE TABLE IF NOT EXISTS users \([\s\S]*?\) WITHOUT ROWID;/)[0]);
    db.exec("INSERT INTO users (username, password, role, akses_fitur, created_at, updated_at) SELECT username, password, role, akses_fitur, created_at, updated_at FROM users_lama_rbac; DROP TABLE users_lama_rbac; COMMIT;");
    console.log("Tabel users diperbarui: role PPK, Pengawas, Petugas tersedia.");
  } }
db.exec(fs.readFileSync(path.join(DBDIR, "schema.sql"), "utf8"));
/* migrasi: basis data lama memakai satu tabel `kv` → salin cadangan, lalu pindahkan tiap kunci ke tabel kategorinya */
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'kv'").get()){
  const bak = DB_FILE.replace(/\.db$/, "") + ".cadangan-sebelum-dibagi.db";
  if (!fs.existsSync(bak)) db.exec(`VACUUM INTO '${bak.replace(/'/g, "''")}'`);
  const rows = db.prepare("SELECT key, value, updated_at FROM kv").all();
  db.exec("BEGIN");
  try{
    for (const r of rows) db.prepare(`INSERT OR REPLACE INTO ${tableOf(r.key)} (key, value, updated_at) VALUES (?, ?, ?)`).run(r.key, r.value, r.updated_at);
    db.exec("DROP TABLE kv"); db.exec("COMMIT");
    console.log(`Basis data dibagi per kategori: ${rows.length} kunci dipindahkan dari tabel kv (cadangan: ${bak})`);
  }catch(e){ db.exec("ROLLBACK"); throw e; }
}
const q = Object.fromEntries(TABLES.map(t => [t, {
  get: db.prepare(`SELECT value FROM ${t} WHERE key = ?`),
  put: db.prepare(`INSERT INTO ${t} (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now', 'localtime')`),
  del: db.prepare(`DELETE FROM ${t} WHERE key = ?`)
}]));
/* perapian: kunci yang tersimpan di tabel yang salah (mis. ditulis server versi lama sebelum aturan kategorinya ditambah) dipindah
   ke tabel kategorinya; bila kunci yang sama ada di dua tabel, yang paling baru (updated_at) dipertahankan. Tanpa ini /api/state.js
   bisa mengirim salinan lama sehingga perubahan terbaru seolah hilang setelah halaman dimuat ulang. */
{ let n = 0; db.exec("BEGIN");
  try{
    for (const t of TABLES) for (const r of db.prepare(`SELECT key, value, updated_at FROM ${t}`).all()){
      const ok = tableOf(r.key); if (ok === t) continue;
      const cur = db.prepare(`SELECT updated_at FROM ${ok} WHERE key = ?`).get(r.key);
      if (!cur || String(r.updated_at) > String(cur.updated_at)) db.prepare(`INSERT OR REPLACE INTO ${ok} (key, value, updated_at) VALUES (?, ?, ?)`).run(r.key, r.value, r.updated_at);
      db.prepare(`DELETE FROM ${t} WHERE key = ?`).run(r.key); n++;
    }
    db.exec("COMMIT"); if (n) console.log(`Perapian basis data: ${n} kunci dipindah ke tabel kategorinya.`);
  }catch(e){ db.exec("ROLLBACK"); throw e; } }
const qAll = db.prepare(TABLES.map(t => `SELECT key, value FROM ${t}`).join(" UNION ALL ") + " ORDER BY key");
const state = () => Object.fromEntries(qAll.all().map(r => [r.key, r.value]));
const KEY = /^st\.[\w.\-]{1,150}$/;

/* ---------- user, password & sesi ---------- */
const SESSION_MS = 12 * 3600 * 1000 /* sesi berakhir setelah 12 jam tidak dipakai */, COOKIE_S = 7 * 86400, USERNAME = /^[A-Za-z0-9._-]{3,32}$/, FITUR = /^[a-z]{1,20}(:(view|create|edit|approve|export))?$/, ROLES = ["Admin", "PPK", "Pengawas", "Petugas", "User"];
const hashPw = (pw, salt = crypto.randomBytes(16).toString("hex")) => `scrypt$${salt}$${crypto.scryptSync(String(pw), salt, 64).toString("hex")}`;
function checkPw(pw, stored){
  const [, salt, h] = String(stored).split("$"); if (!salt || !h) return false;
  const a = Buffer.from(h, "hex"), b = crypto.scryptSync(String(pw), salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const sha = t => crypto.createHash("sha256").update(t).digest("hex");
const U = {
  get: db.prepare("SELECT username, password, role, akses_fitur FROM users WHERE username = ?"),
  all: db.prepare("SELECT username, role, akses_fitur, created_at, updated_at FROM users ORDER BY role = 'Admin' DESC, username"),
  add: db.prepare("INSERT INTO users (username, password, role, akses_fitur) VALUES (?, ?, ?, ?)"),
  set: db.prepare("UPDATE users SET role = ?, akses_fitur = ?, updated_at = datetime('now', 'localtime') WHERE username = ?"),
  pw: db.prepare("UPDATE users SET password = ?, updated_at = datetime('now', 'localtime') WHERE username = ?"),
  del: db.prepare("DELETE FROM users WHERE username = ?"),
  admins: db.prepare("SELECT count(*) AS n FROM users WHERE role = 'Admin'"),
  count: db.prepare("SELECT count(*) AS n FROM users")
};
const S = {
  get: db.prepare("SELECT username, expires FROM sessions WHERE token = ?"),
  add: db.prepare("INSERT INTO sessions (token, username, expires) VALUES (?, ?, ?)"),
  del: db.prepare("DELETE FROM sessions WHERE token = ?"),
  delUser: db.prepare("DELETE FROM sessions WHERE username = ? AND token <> ?"),
  touch: db.prepare("UPDATE sessions SET expires = ? WHERE token = ?"),
  sweep: db.prepare("DELETE FROM sessions WHERE expires < ?")
};
if (!U.count.get().n){ U.add.run("admin", hashPw("admin"), "Admin", "[]"); console.log("Akun awal dibuat: admin / admin — segera ganti password-nya."); }
S.sweep.run(Date.now());
const pub = u => ({ username: u.username, role: u.role, fitur: JSON.parse(u.akses_fitur) });
const cookieSid = req => (/(?:^|;\s*)gc_sid=([a-f0-9]{64})/.exec(req.headers.cookie || "") || [])[1] || "";
/** user yang sedang login (dari kuki sesi), atau null */
function who(req){
  const sid = cookieSid(req); if (!sid) return null;
  const s = S.get.get(sha(sid)); if (!s) return null;
  if (s.expires < Date.now()){ S.del.run(sha(sid)); return null; }
  if (s.expires - Date.now() < SESSION_MS - 600000) S.touch.run(Date.now() + SESSION_MS, sha(sid));   // masih dipakai → perpanjang
  return U.get.get(s.username) || null;
}
const setSid = (sid, age) => ({ "Set-Cookie": `gc_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}` });
/* pembatas tebak password: 5 kali gagal per alamat + username → tunggu 5 menit */
const tries = new Map();
const tryKey = (req, name) => (req.socket.remoteAddress || "") + "|" + String(name).toLowerCase();
function cleanFitur(v){ return Array.isArray(v) ? [...new Set(v.filter(x => typeof x === "string" && FITUR.test(x)))].slice(0, 400) : []; }
const cleanRole = r => ROLES.includes(r) ? r : "User";
/* ---------- hak akses per menu & aksi: "menu" (semua aksi, format lama) atau "menu:aksi" ---------- */
const boleh = (u, menu, aksi) => { if (u.role === "Admin") return true; const f = JSON.parse(u.akses_fitur || "[]"), has = m => f.includes(m) || f.includes(m + ":" + aksi);
  /* menu KAK & Daftar Laporan dipisah dari Laporan Perjalanan: tanpa hak sendiri → mewarisi hak "lapdin" (akun lama) */
  return has(menu) || ((menu === "kak" || menu === "dhadir" || menu === "undangan" || menu === "linstr" || menu === "lpel" || menu === "lapdaftar") && !f.some(x => x === menu || x.startsWith(menu + ":")) && has("lapdin")); };
const bolehTulis = (u, menus) => menus.some(mn => ["create", "edit", "approve"].some(a => boleh(u, mn, a)));
/* kunci data → menu yang boleh mengubahnya. Data anggaran saling terkait (RAB mengisi RPD & Permintaan Revisi), jadi dijaga per kelompok.
   Kunci lain (pilihan tampilan, tahun aktif, dst.) boleh diubah semua user yang login. */
const TULIS = [
  [/^st\.(records|rincian|massRows|massCommon)$/, ["form", "mass", "list"]],
  [/^st\.honor$/, ["honor"]],
  [/^st\.surat$/, ["nomor"]],
  [/^st\.((rab|rpd|rpdKet|rpdSup|rpdFin|tup|up|revisi)(\.[\w.\-]+)?|tr\.[\w.\-]+)$/, ["rab", "dukman", "rablist", "rpd", "tup", "up", "revisi", "honor"]],
  [/^st\.lapdin\.kak$/, ["kak"]], [/^st\.lapdin\.hadir$/, ["dhadir"]], [/^st\.lapdin\.undangan$/, ["undangan"]], [/^st\.lapdin\.instr$/, ["linstr"]], [/^st\.lapdin\.lpel$/, ["lpel"]], [/^st\.lapdin(\.[\w.\-]+)?$/, ["lapdin"]],
  [/^st\.(pegawai|rekening|ptkp)$/, ["peg"]],
  [/^st\.(kampung|tarif)$/, ["ref"]],
  [/^st\.(pok\.[\w.\-]+|pokYears)$/, ["pok"]],
  [/^st\.kode$/, ["arsip", "pok"]],
  [/^st\.spj$/, ["spj", "tup"]],   // Arsip › Pemeriksaan SPJ; akun lama dengan hak Catat TUP tetap boleh   // Klasifikasi Arsip (menu sendiri); akun lama dengan hak POK tetap boleh
  [/^st\.(template|templateRB|suratFmt|rabAkun|tpl\.\w+|xtpl\.\w+)$/, ["set"]]
];
const menuTulis = key => (TULIS.find(([re]) => re.test(key)) || [null, null])[1];
async function jsonBody(req){
  if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) throw Object.assign(new Error("Content-Type harus application/json"), { status: 415 });
  try{ const o = JSON.parse(await readBody(req)); if (!o || typeof o !== "object") throw 0; return o; }catch(e){ if (e && e.status) throw e; throw Object.assign(new Error("Isi bukan JSON yang sah"), { status: 400 }); }
}
const pwOk = pw => typeof pw === "string" && pw.length >= 4 && pw.length <= 200;

/* ---------- berkas biner: wallpaper halaman login ---------- */
const B = {
  get: db.prepare("SELECT mime, data, meta, updated_at FROM berkas WHERE nama = ?"),
  info: db.prepare("SELECT mime, meta, updated_at, length(data) AS n FROM berkas WHERE nama = ?"),
  put: db.prepare("INSERT INTO berkas (nama, mime, data, meta) VALUES (?, ?, ?, ?) ON CONFLICT (nama) DO UPDATE SET mime = excluded.mime, data = excluded.data, meta = excluded.meta, updated_at = datetime('now', 'localtime')"),
  del: db.prepare("DELETE FROM berkas WHERE nama = ?")
};
const WP = "login-wallpaper", WP_MAX = 8 * 1024 * 1024, FOTO_MAX = 6 * 1024 * 1024;
/* konfigurasi Gemini: HANYA dari GEMINI_API_KEY / GEMINI_MODEL — variabel lingkungan sistem atau berkas .env (tidak pernah di basis data, tidak pernah ke browser).
   src: "env" = variabel lingkungan sistem (tidak bisa diubah dari aplikasi) · ".env" = berkas .env (diatur Admin dari Manajemen User) */
const AI_CFG_LAMA = "cfg-gemini", AI_MODEL0 = "gemini-flash-latest", AI_MODEL_LITE = "gemini-flash-lite-latest";   // alias Google: selalu model Flash terbaru (nama bernomor seperti gemini-2.5-flash bisa dipensiunkan)
/** nama model Gemini yang sah: gemini-… (mis. gemini-2.5-flash); selain itu (mis. "Gemini") → model bawaan */
const AI_MODEL_OK = m => /^(models\/)?gemini-[\w.\-]{1,60}$/i.test(m);
function aiCfg(){ const key = String(process.env.GEMINI_API_KEY || "").trim(), m0 = String(process.env.GEMINI_MODEL || "").trim(), model = AI_MODEL_OK(m0) ? m0.replace(/^models\//i, "") : AI_MODEL0;
  return { key, model, src: !key ? "" : ENV_SISTEM.has("GEMINI_API_KEY") ? "env" : ".env" }; }
/* pindahan sekali jalan: key yang dulu diisi Admin di tabel berkas → .env, lalu dihapus dari basis data */
{ const r = B.get.get(AI_CFG_LAMA);
  if (r){ try{ const o = JSON.parse(Buffer.from(r.data).toString("utf8"));
      if (o.key && !process.env.GEMINI_API_KEY){ envSet("GEMINI_API_KEY", String(o.key)); if (o.model && !process.env.GEMINI_MODEL) envSet("GEMINI_MODEL", String(o.model)); console.log("API key Gemini dipindahkan dari basis data ke " + ENV_FILE); }
      B.del.run(AI_CFG_LAMA); }catch(e){ console.warn("Pindahan key Gemini ke .env gagal: " + e.message); } } }
/* ---------- asisten Gemini: SATU panggilan per bagian dokumen → { versi, saran } ----------
   versi = teks yang dirapikan (atau draf bila kosong) — tidak langsung mengganti isian; saran = 3–6 saran penulisan + contoh kalimat. */
const AI_GAYA = {
  lapdin: "Dokumen: uraian Laporan Perjalanan Dinas BPS Kabupaten Maybrat untuk satu hari. Bahasa Indonesia baku, sudut pandang orang pertama (\"saya\"; \"kami\" bila laporan kolektif), formal namun mengalir. " +
    "Bentuk: ESAI naratif — 2–4 paragraf utuh yang runtut secara kronologis (berangkat / tiba, kegiatan inti & hasilnya, penutup hari itu), kalimat saling bersambung dengan kata penghubung. " +
    "TANPA poin, butir, penomoran, sub-judul, atau markdown; tanpa judul hari; pisahkan paragraf dengan satu baris kosong. Jangan menambahkan salam atau komentar tentang tugas ini.",
  lpel: "Dokumen: Laporan Penyelenggaraan Pelatihan Petugas kegiatan sensus / survei BPS Kabupaten Maybrat (diisi panitia). Bahasa Indonesia baku, formal, gaya dokumen pemerintah. " +
    "Bentuk: ESAI — paragraf utuh. Tujuan pelatihan: 1 paragraf. Hasil evaluasi pelatihan: 1–2 paragraf ringkas (pelaksanaan, capaian, kendala). Tindak lanjut: 1 paragraf berisi langkah perbaikan. " +
    "TANPA poin, butir, penomoran, judul, atau markdown; pisahkan paragraf dengan satu baris kosong.",
  linstr: "Dokumen: Laporan Instruktur / fasilitator (Inda / Innas / Intama) kepada Kepala Pusdiklat BPS, bagian ringkasan pelaksanaan pelatihan di kelas yang diampu. " +
    "Bahasa Indonesia baku, formal, sudut pandang orang pertama (\"saya\"). Bentuk: ESAI — 1–2 paragraf utuh (materi yang disampaikan, jalannya kelas & keaktifan peserta, kendala dan solusinya). " +
    "TANPA poin, butir, penomoran, judul, atau markdown; pisahkan paragraf dengan satu baris kosong.",
  kak: "Dokumen: Kerangka Acuan Kerja (KAK) BPS Kabupaten Maybrat. Bahasa Indonesia baku, formal, gaya dokumen pemerintah. " +
    "Bentuk: ESAI — paragraf utuh dengan kalimat lengkap yang saling bersambung. Maksud dan Tujuan: 2–4 paragraf (latar belakang & pentingnya data, maksud, tujuan). Waktu / Petugas: 1 paragraf singkat. Keluaran: 1 paragraf. " +
    "TANPA poin, butir, penomoran, judul bagian, atau markdown; pisahkan paragraf dengan satu baris kosong."
};
const aiSys = jenis => AI_GAYA[jenis] + " Teks penulis sering berupa KATA KUNCI atau catatan singkat — kembangkan menjadi esai yang lengkap dan enak dibaca. Tugas Anda untuk SATU bagian dokumen: " +
  "(1) \"versi\": esai sesuai aturan di atas yang mengembangkan SEMUA kata kunci / fakta penulis (tidak ada yang dihilangkan); bila teks kosong, susun esai draf yang wajar dari konteks. " +
  "Di dalam esai jangan menulis penanda [ … ]; bila suatu detail belum diketahui, tulis secara umum tanpa menyebut angka, nama, atau jam baru. " +
  "(2) \"saran\": PALING BANYAK 3 saran terpenting (informasi penting yang belum ada, ejaan EYD, kejelasan, istilah baku, alur) — masing-masing SATU kalimat pendek maks. 15 kata, " +
  "dengan \"contoh\" berupa SATU kalimat pendek (maks. 20 kata) siap disisipkan ke esai bila berguna, atau \"\". " +
  "Gunakan HANYA fakta dari teks & konteks: jangan mengarang angka, jumlah, nama, jam, tanggal, kendaraan, regulasi, atau hasil. " +
  "Di \"contoh\", setiap informasi yang belum ada di teks/konteks wajib ditulis [ … ] (mis. \"Kami berangkat menggunakan [ … ] dan tiba sekitar pukul [ … ] WIT.\"). " +
  "Jawab HANYA JSON: {\"versi\": \"…\", \"saran\": [{\"saran\": \"…\", \"contoh\": \"…\"}]}.";
async function aiGemini(res, c, jenis, prompt){
  try{
    const panggil = model => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": c.key }, signal: AbortSignal.timeout(45000),
      body: js({ systemInstruction: { parts: [{ text: aiSys(jenis) }] }, contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.35, maxOutputTokens: 8192, responseMimeType: "application/json" } }) });
    /* model yang diatur → bila dipensiunkan / tidak dikenal / sedang sibuk (503, 429, "high demand"): alias bawaan → alias Flash-Lite */
    const urutan = [...new Set([c.model, AI_MODEL0, AI_MODEL_LITE])];
    let r, j = {}, model = c.model, sibuk = false;
    for (let i = 0; i < urutan.length; i++){
      model = urutan[i]; let habis = false;
      try{ r = await panggil(model); j = await r.json().catch(() => ({})); }catch(e){ if (e.name !== "TimeoutError" && e.name !== "AbortError") throw e; habis = true; r = { ok: false, status: 504 }; j = { error: { message: "waktu tunggu habis" } }; }
      if (r.ok) break;
      const msg = String(j.error?.message || ""), hilang = r.status === 404 || /no longer available|not found|not supported|unexpected model/i.test(msg);
      sibuk = habis || r.status === 503 || r.status === 429 || /high demand|overloaded|unavailable|try again later|resource.?exhausted/i.test(msg);
      if (!hilang && !sibuk) break;
      if (i < urutan.length - 1){ console.warn(`Gemini "${model}" ${sibuk ? "sedang sibuk" : "tidak tersedia"} — mencoba ${urutan[i + 1]}`); if (sibuk) await new Promise(ok => setTimeout(ok, 1500)); }
    }
    if (!r.ok) return fail(res, sibuk ? 503 : 502, sibuk ? "Gemini sedang sibuk (permintaan sangat tinggi di server Google) — coba lagi beberapa saat lagi." : "Gemini menolak permintaan: " + String(j.error?.message || "HTTP " + r.status).slice(0, 300));
    const out = (j.candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("").trim().replace(/^```\w*\n?|```$/g, "");
    if (!out) return fail(res, 502, "Gemini tidak mengembalikan teks" + (j.promptFeedback?.blockReason ? " (" + j.promptFeedback.blockReason + ")" : j.candidates?.[0]?.finishReason ? " (" + j.candidates[0].finishReason + ")" : ""));
    let o; try{ o = JSON.parse(out); }catch(e){ return fail(res, 502, "Jawaban Gemini tidak terbaca" + (j.candidates?.[0]?.finishReason === "MAX_TOKENS" ? " (terpotong — teks terlalu panjang)" : "")); }
    const arr = Array.isArray(o) ? o : Array.isArray(o?.saran) ? o.saran : [], bersih = t => String(t || "").replace(/\*\*/g, "").trim();
    const saran = arr.slice(0, 3).map(x => typeof x === "string" ? { saran: bersih(x), contoh: "" } : { saran: bersih(x?.saran).slice(0, 220), contoh: bersih(x?.contoh).slice(0, 300) }).filter(x => x.saran);
    return send(res, 200, js({ versi: bersih(Array.isArray(o) ? "" : o?.versi).replace(/\n{3,}/g, "\n\n").slice(0, 20000), saran, model }));
  }catch(e){ return fail(res, 504, "Gemini tidak terjangkau: " + e.message); }
}
/** jenis gambar dari isi berkasnya (bukan dari header), hanya JPEG/PNG/WebP — SVG ditolak karena bisa memuat skrip */
function imgMime(b){
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return "";
}
function readRaw(req, max){
  return new Promise((ok, no) => { const parts = []; let n = 0;
    req.on("data", c => { n += c.length; if (n > max){ no(Object.assign(new Error(`Gambar terlalu besar (maks. ${max / 1048576} MB)`), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on("end", () => ok(Buffer.concat(parts))); req.on("error", no); });
}
const wpTag = r => '"' + sha(r.updated_at + "|" + r.n).slice(0, 16) + '"';

/* ---------- data bawaan (tetap; dibaca sekali saat mulai) dari database/seed/ ----------
     master/    pegawai, kampung, tarif, kode-klasifikasi, pok-<tahun>
     output/    surat-tugas (data surat), rincian-biaya (rincian biaya tiap surat; dicocokkan lewat NO + TGL_TERBIT_ST)
     template/  surat_tugas.docx (ST, SPD, Lampiran SPPD, Lampiran ST), rincian_biaya.docx (kuitansi, pengeluaran riil, rincian, pernyataan), permintaan_tup.docx, laporan_perjalanan.docx (1 petugas), laporan_perjalanan_kolektif.docx (ST Terlampir), kak.docx (tanpa tanda tangan), daftar_hadir.xlsx (Laporan › Daftar Hadir), undangan.docx (Laporan › Undangan, tanpa tanda tangan & stempel), laporan_instruktur.docx & laporan_pelatihan.docx (Laporan › Laporan Instruktur / Laporan Pelatihan) */
const js = v => JSON.stringify(v);
const seedDir = path.join(DBDIR, "seed"), seedJson = f => JSON.parse(fs.readFileSync(path.join(seedDir, f), "utf8")), b64 = f => fs.readFileSync(path.join(seedDir, "template", f)).toString("base64");
const pokY = Object.fromEntries(fs.readdirSync(path.join(seedDir, "master")).map(f => f.match(/^pok-(\d{4})\.json$/)).filter(Boolean).sort((a, b) => a[1] - b[1]).map(m => [m[1], seedJson("master/" + m[0])]));
const stKey = r => r.NO + "|" + r.TGL_TERBIT_ST, biaya = new Map(seedJson("output/rincian-biaya.json").map(b => [stKey(b), b]));
const seedRecords = seedJson("output/surat-tugas.json").map(r => ({ ...r, ...biaya.get(stKey(r)) }));
const SEED = { pegawai: seedJson("master/pegawai.json"), records: seedRecords, kampung: seedJson("master/kampung.json"), tarif: seedJson("master/tarif.json"),
  kode: seedJson("master/kode-klasifikasi.json"), pok: Object.values(pokY)[0], pokY };
const SEED_JS = "const SEED = " + js(SEED) + ";\n" +
  "const TEMPLATE_DEFAULT = " + js(b64("surat_tugas.docx")) + ";\n" +
  "const TEMPLATE_RB_DEFAULT = " + js(b64("rincian_biaya.docx")) + ";\n" +
  "const TUPREQ_TPL = " + js(b64("permintaan_tup.docx")) + ";\n" +
  "const LAPDIN_TPL = " + js(b64("laporan_perjalanan.docx")) + ";\n" +
  "const LAPDIN_KOL_TPL = " + js(b64("laporan_perjalanan_kolektif.docx")) + ";\n" +
  "const KAK_TPL = " + js(b64("kak.docx")) + ";\n" +
  "const DHADIR_TPL = " + js(b64("daftar_hadir.xlsx")) + ";\n" +
  "const UNDANGAN_TPL = " + js(b64("undangan.docx")) + ";\n" +
  "const INSTR_TPL = " + js(b64("laporan_instruktur.docx")) + ";\n" +
  "const LPEL_TPL = " + js(b64("laporan_pelatihan.docx")) + ";\n";
const SEED_ETAG = '"' + crypto.createHash("sha1").update(SEED_JS).digest("hex") + '"';

/* ---------- bantuan HTTP ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
/* gzip: teks (html/css/js/json/svg) dikompres bila browser mendukung — unduhan awal ±5 MB jadi ±1,3 MB.
   Hasil kompres berkas tetap (seed.js, berkas front end) disimpan per ETag agar tidak dikompres ulang. */
const GZ_TYPE = /^(text\/|application\/json|image\/svg)/, gzCache = new Map();
function gz(body, key){
  if (key && gzCache.has(key)) return gzCache.get(key);
  const z = zlib.gzipSync(body, { level: 6 });
  if (key){ if (gzCache.size > 200) gzCache.clear(); gzCache.set(key, z); }
  return z;
}
function send(res, status, body, type = "application/json; charset=utf-8", extra = {}){
  const h = { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra };
  if (res.gz && typeof body === "string" && body.length > 1400 && GZ_TYPE.test(type)){ body = gz(body, extra.ETag); h["Content-Encoding"] = "gzip"; h.Vary = "Accept-Encoding"; }
  res.writeHead(status, h); res.end(body);
}
const fail = (res, status, msg) => send(res, status, JSON.stringify({ error: msg }));
function readBody(req){
  return new Promise((ok, no) => { const parts = []; let n = 0;
    req.on("data", c => { n += c.length; if (n > MAX_BODY){ no(Object.assign(new Error("Isi terlalu besar"), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on("end", () => ok(Buffer.concat(parts).toString("utf8"))); req.on("error", no); });
}
/* Selain login: tolak permintaan yang berasal dari situs lain, agar halaman web asing tidak bisa membaca/mengubah data. */
function foreign(req){
  if (req.headers["sec-fetch-site"] === "cross-site") return true;
  const o = req.headers.origin; if (!o) return false;
  try{ return new URL(o).host !== req.headers.host; }catch(e){ return true; }
}

/* ---------- API ---------- */
async function api(req, res, p){
  if (foreign(req)) return fail(res, 403, "Permintaan lintas situs ditolak");
  const m = req.method;
  if (p === "/api/login" && m === "POST"){
    const b = await jsonBody(req), name = String(b.username || "").trim(), k = tryKey(req, name), t = tries.get(k);
    if (t && t.n >= 5 && t.until > Date.now()) return fail(res, 429, `Terlalu banyak percobaan. Coba lagi ${Math.ceil((t.until - Date.now()) / 60000)} menit lagi.`);
    const u = U.get.get(name);
    if (!u || !checkPw(b.password ?? "", u.password)){
      if (!u) hashPw(String(b.password ?? ""));   // samakan waktu jawab, agar username yang ada tidak bisa ditebak
      const n = (t && t.until > Date.now() ? t.n : 0) + 1; tries.set(k, { n, until: Date.now() + 5 * 60000 });
      return fail(res, 401, "Username atau password salah");
    }
    tries.delete(k);
    const sid = crypto.randomBytes(32).toString("hex"); S.sweep.run(Date.now()); S.add.run(sha(sid), u.username, Date.now() + SESSION_MS);
    return send(res, 200, js({ ok: true, user: pub(u) }), undefined, setSid(sid, COOKIE_S));
  }
  /* wallpaper login: dibaca tanpa login (halaman login memerlukannya) */
  if (p === "/api/wallpaper/info" && m === "GET"){
    const r = B.info.get(WP); if (!r) return send(res, 200, '{"ada":false}');
    const meta = JSON.parse(r.meta);
    return send(res, 200, js({ ada: true, accent: /^#[0-9a-f]{6}$/i.test(meta.accent || "") ? meta.accent : null, v: wpTag(r).slice(1, -1) }));
  }
  if (p === "/api/wallpaper" && m === "GET"){
    const r = B.info.get(WP); if (!r) return fail(res, 404, "Belum ada wallpaper");
    const tag = wpTag(r), head = { ETag: tag, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
    if (req.headers["if-none-match"] === tag){ res.writeHead(304, head); return res.end(); }
    const f = B.get.get(WP); res.writeHead(200, { ...head, "Content-Type": f.mime, "Content-Length": f.data.length }); return res.end(f.data);
  }
  if (p === "/api/logout" && m === "POST"){ const sid = cookieSid(req); if (sid) S.del.run(sha(sid)); return send(res, 200, '{"ok":true}', undefined, setSid("", 0)); }
  const me = who(req);
  if (!me) return fail(res, 401, "Belum login");
  if (p === "/api/me" && m === "GET") return send(res, 200, js(pub(me)));
  if (p === "/api/password" && m === "POST"){
    const b = await jsonBody(req);
    if (!checkPw(b.lama ?? "", me.password)) return fail(res, 403, "Password lama salah");
    if (!pwOk(b.baru)) return fail(res, 400, "Password baru minimal 4 karakter");
    U.pw.run(hashPw(b.baru), me.username); S.delUser.run(me.username, sha(cookieSid(req)));
    return send(res, 200, '{"ok":true}');
  }
  if (p === "/api/users" || p.startsWith("/api/users/")){
    if (me.role !== "Admin") return fail(res, 403, "Khusus Admin");
    if (p === "/api/users" && m === "GET") return send(res, 200, js(U.all.all().map(u => ({ username: u.username, role: u.role, fitur: JSON.parse(u.akses_fitur), dibuat: u.created_at, diubah: u.updated_at }))));
    if (p === "/api/users" && m === "POST"){
      const b = await jsonBody(req), name = String(b.username || "").trim();
      if (!USERNAME.test(name)) return fail(res, 400, "Username 3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung");
      if (!pwOk(b.password)) return fail(res, 400, "Password minimal 4 karakter");
      if (U.get.get(name)) return fail(res, 409, `Username "${name}" sudah dipakai`);
      U.add.run(name, hashPw(b.password), cleanRole(b.role), js(cleanFitur(b.fitur)));
      return send(res, 200, '{"ok":true}');
    }
    if (p.startsWith("/api/users/")){
      let name; try{ name = decodeURIComponent(p.slice(11)); }catch(e){ return fail(res, 400, "Username tidak sah"); }
      const u = U.get.get(name); if (!u) return fail(res, 404, "User tidak ditemukan");
      const self = u.username.toLowerCase() === me.username.toLowerCase(), lastAdmin = u.role === "Admin" && U.admins.get().n <= 1;
      if (m === "PUT"){
        const b = await jsonBody(req), role = b.role === undefined ? u.role : cleanRole(b.role);
        if (role !== "Admin" && lastAdmin) return fail(res, 400, "Harus ada minimal satu Admin");
        if (b.password !== undefined && b.password !== "" && !pwOk(b.password)) return fail(res, 400, "Password minimal 4 karakter");
        U.set.run(role, b.fitur === undefined ? u.akses_fitur : js(cleanFitur(b.fitur)), u.username);
        if (b.password){ U.pw.run(hashPw(b.password), u.username); S.delUser.run(u.username, self ? sha(cookieSid(req)) : ""); }
        return send(res, 200, '{"ok":true}');
      }
      if (m === "DELETE"){
        if (self) return fail(res, 400, "Tidak bisa menghapus akun yang sedang dipakai");
        if (lastAdmin) return fail(res, 400, "Harus ada minimal satu Admin");
        U.del.run(u.username); S.delUser.run(u.username, "");
        return send(res, 200, '{"ok":true}');
      }
    }
    return fail(res, 405, "Metode tidak didukung");
  }
  /* foto dokumentasi laporan perjalanan dinas: disimpan di tabel berkas (bukan di state.js agar halaman tetap ringan) */
  const fm = /^\/api\/foto\/(lapdin-[a-z0-9]{1,40}-[a-z0-9]{1,40})$/.exec(p);
  if (fm){
    const nama = fm[1];
    if (m === "GET"){
      const f = B.get.get(nama); if (!f) return fail(res, 404, "Foto tidak ditemukan");
      const tag = '"' + sha(f.updated_at + "|" + f.data.length).slice(0, 16) + '"', head = { ETag: tag, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
      if (req.headers["if-none-match"] === tag){ res.writeHead(304, head); return res.end(); }
      res.writeHead(200, { ...head, "Content-Type": f.mime, "Content-Length": f.data.length }); return res.end(f.data);
    }
    if ((m === "PUT" || m === "DELETE") && !bolehTulis(me, ["lapdin", "linstr"])) return fail(res, 403, "Anda tidak punya hak mengubah laporan");   // foto Laporan Perjalanan & dokumentasi Laporan Instruktur
    if (m === "PUT"){
      const buf = await readRaw(req, FOTO_MAX), mime = imgMime(buf);
      if (!mime) return fail(res, 415, "Foto harus JPEG, PNG, atau WebP");
      B.put.run(nama, mime, buf, js({ oleh: me.username })); return send(res, 200, '{"ok":true}');
    }
    if (m === "DELETE"){ B.del.run(nama); return send(res, 200, '{"ok":true}'); }
    return fail(res, 405, "Metode tidak didukung");
  }
  /* asisten penulisan Gemini: key hanya di server (GEMINI_API_KEY dari lingkungan sistem atau .env), browser tidak pernah melihatnya */
  if (p === "/api/ai/status" && m === "GET"){ const c = aiCfg(); return send(res, 200, js({ aktif: !!c.key, model: c.model, sumber: c.src, admin: me.role === "Admin" })); }
  if (p === "/api/ai/key"){
    if (me.role !== "Admin") return fail(res, 403, "Khusus Admin");
    if (aiCfg().src === "env") return fail(res, 409, "API key diatur lewat variabel lingkungan GEMINI_API_KEY di server — ubah di sana");
    try{
      if (m === "DELETE"){ envSet("GEMINI_API_KEY", null); return send(res, 200, '{"ok":true}'); }
      if (m === "PUT"){ const b = await jsonBody(req), key = String(b.key || "").trim(), model = String(b.model || "").trim();
        if (model && !AI_MODEL_OK(model)) return fail(res, 400, "Nama model tidak sah — tulis seperti gemini-flash-latest atau gemini-3.8-flash, atau kosongkan untuk model bawaan");
        if (key && !/^[\w\-]{10,200}$/.test(key)) return fail(res, 400, "API key tidak sah");
        if (!key && !aiCfg().key) return fail(res, 400, "Isi API key Gemini");
        if (key) envSet("GEMINI_API_KEY", key);
        if (model && !ENV_SISTEM.has("GEMINI_MODEL")) envSet("GEMINI_MODEL", model);
        return send(res, 200, '{"ok":true}'); }
    }catch(e){ return fail(res, 500, "Gagal menulis " + path.basename(ENV_FILE) + ": " + e.message); }
    return fail(res, 405, "Metode tidak didukung");
  }
  /* Gemini untuk satu bagian Laporan Perjalanan / KAK → { versi, saran: [{ saran, contoh }] } */
  if (p === "/api/ai/gemini" && m === "POST"){
    const b = await jsonBody(req), jenis = ["kak", "lpel", "linstr"].includes(b.jenis) ? b.jenis : "lapdin", cut = (s, n) => String(s || "").slice(0, n);
    if (!bolehTulis(me, [jenis])) return fail(res, 403, "Anda tidak punya hak mengubah laporan");
    const c = aiCfg(); if (!c.key) return fail(res, 503, "Asisten Gemini belum diaktifkan — isi GEMINI_API_KEY di berkas .env server atau di Manajemen User (Admin)");
    const prompt = [`Bagian: ${cut(b.bagian, 200)}`, `Konteks dokumen:\n${cut(b.konteks, 3000) || "-"}`, `Teks penulis:\n${cut(b.teks, 12000) || "(kosong — susun draf)"}`].join("\n");
    return aiGemini(res, c, jenis, prompt);
  }
  if (p === "/api/wallpaper"){
    if (me.role !== "Admin") return fail(res, 403, "Khusus Admin");
    if (m === "DELETE"){ B.del.run(WP); return send(res, 200, '{"ok":true}'); }
    if (m === "PUT"){
      const buf = await readRaw(req, WP_MAX), mime = imgMime(buf);
      if (!mime) return fail(res, 415, "Gambar harus JPEG, PNG, atau WebP");
      const a = new URL(req.url, "http://x").searchParams.get("accent") || "";
      B.put.run(WP, mime, buf, js(/^#[0-9a-f]{6}$/i.test(a) ? { accent: a.toLowerCase() } : {}));
      return send(res, 200, '{"ok":true}');
    }
    return fail(res, 405, "Metode tidak didukung");
  }
  if (p === "/api/seed.js" && m === "GET"){
    if (req.headers["if-none-match"] === SEED_ETAG){ res.writeHead(304, { ETag: SEED_ETAG, "Cache-Control": "no-cache" }); return res.end(); }
    return send(res, 200, SEED_JS, MIME[".js"], { ETag: SEED_ETAG, "Cache-Control": "no-cache" });
  }
  if (p === "/api/state.js" && m === "GET") return send(res, 200, "const __GC_STATE = " + js(state()) + ";\nconst __GC_USER = " + js(pub(me)) + ";\n", MIME[".js"]);
  if (p === "/api/kv" && m === "GET") return send(res, 200, "{" + qAll.all().map(r => JSON.stringify(r.key) + ":" + r.value).join(",") + "}");
  if (p.startsWith("/api/kv/")){
    let key; try{ key = decodeURIComponent(p.slice(8)); }catch(e){ return fail(res, 400, "Kunci tidak sah"); }
    if (!KEY.test(key)) return fail(res, 400, "Kunci tidak sah");
    const t = q[tableOf(key)];
    if (m === "GET"){ const r = t.get.get(key); return r ? send(res, 200, r.value) : fail(res, 404, "Tidak ditemukan"); }
    if (m === "PUT" || m === "DELETE"){ const mn = menuTulis(key); if (mn && !bolehTulis(me, mn)) return fail(res, 403, "Anda tidak punya hak mengubah data ini"); }
    if (m === "PUT"){
      if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) return fail(res, 415, "Content-Type harus application/json");
      const body = await readBody(req);
      try{ JSON.parse(body); }catch(e){ return fail(res, 400, "Isi bukan JSON yang sah"); }
      t.put.run(key, body); for (const o of TABLES) if (q[o] !== t) q[o].del.run(key);   // satu kunci = satu tabel
      return send(res, 200, '{"ok":true}');
    }
    if (m === "DELETE"){ for (const o of TABLES) q[o].del.run(key); return send(res, 200, '{"ok":true}'); }
    return fail(res, 405, "Metode tidak didukung");
  }
  return fail(res, 404, "Tidak ditemukan");
}

/* ---------- berkas front end (hanya yang memang untuk browser) ---------- */
const STATIC = /^\/((index|login)\.html|(css|js|vendor|fonts|assets)\/[\w.\-]+)$/;
function file(req, res, p){
  if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "Metode tidak didukung");
  if (p === "/") p = "/index.html";
  if (!STATIC.test(p)) return fail(res, 404, "Tidak ditemukan");
  /* halaman utama hanya untuk yang sudah login; yang sudah login tidak perlu melihat halaman login lagi */
  if (p === "/index.html" && !who(req)){ res.writeHead(302, { Location: "/login.html", "Cache-Control": "no-store" }); return res.end(); }
  if (p === "/login.html" && who(req)){ res.writeHead(302, { Location: "/", "Cache-Control": "no-store" }); return res.end(); }
  const f = path.join(FRONT, p);
  fs.stat(f, (err, st) => {
    if (err || !st.isFile()) return fail(res, 404, "Tidak ditemukan");
    const tag = `"${st.size}-${Math.round(st.mtimeMs)}"`, head = { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-cache", ETag: tag, "X-Content-Type-Options": "nosniff" };
    if (GZ_TYPE.test(head["Content-Type"])) head.Vary = "Accept-Encoding";
    if (req.headers["if-none-match"] === tag){ res.writeHead(304, head); return res.end(); }
    if (res.gz && head.Vary && st.size > 1400){
      const key = f + "|" + tag;
      const out = z => { res.writeHead(200, { ...head, "Content-Encoding": "gzip", "Content-Length": z.length }); res.end(req.method === "HEAD" ? undefined : z); };
      if (gzCache.has(key)) return out(gzCache.get(key));
      return fs.readFile(f, (e2, buf) => { if (e2) return fail(res, 500, "Berkas tidak terbaca"); out(gz(buf, key)); });
    }
    res.writeHead(200, { ...head, "Content-Length": st.size });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(f).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  res.gz = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  let p; try{ p = new URL(req.url, "http://x").pathname; }catch(e){ return fail(res, 400, "URL tidak sah"); }
  if (p.startsWith("/api/")) api(req, res, p).catch(e => { if (!res.headersSent) fail(res, e.status || 500, e.message); else res.destroy(); if (!e.status) console.error(e); });
  else file(req, res, p);
});
server.listen(PORT, HOST, () => console.log(`GrandCodex: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}  ·  basis data: ${DB_FILE}`));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { server.close(); server.closeAllConnections?.(); try{ db.close(); }catch(e){} process.exit(0); });
