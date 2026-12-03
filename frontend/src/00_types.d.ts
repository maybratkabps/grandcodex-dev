/* Deklarasi tipe global GrandCodex: pustaka pihak ketiga (dimuat sebagai <script>) dan model data. */

/* ---------- pustaka ---------- */
declare const XLSX: typeof import("xlsx");
declare const JSZip: typeof import("jszip");
type JSZipT = InstanceType<typeof JSZip>;
type XlsxWB = import("xlsx").WorkBook;
type XlsxWS = import("xlsx").WorkSheet;
declare const docx: typeof import("docx-preview");
declare const pdfjsLib: typeof import("pdfjs-dist/types/src/pdf");
type PdfTextItem = import("pdfjs-dist/types/src/display/api").TextItem;

/* ---------- dari back end ---------- */
/* api/seed.js: data bawaan & template .docx (base64) dari database/seed/ */
declare const SEED: Seed;
/** template bawaan Surat Tugas (ST, SPD, Lampiran SPPD, Lampiran ST) */
declare const TEMPLATE_DEFAULT: string;
/** template bawaan Rincian Biaya (kuitansi, pengeluaran riil, rincian, pernyataan) */
declare const TEMPLATE_RB_DEFAULT: string;
declare const TUPREQ_TPL: string;
declare const LAPDIN_TPL: string;
declare const LAPDIN_KOL_TPL: string;   // laporan kolektif (ST Terlampir) — layout "SPJ Konsul dan Rekon"
declare const KAK_TPL: string;
declare const DHADIR_TPL: string;
declare const UNDANGAN_TPL: string;
declare const INSTR_TPL: string;
declare const LPEL_TPL: string;
/* api/state.js: isi basis data saat halaman dimuat (kunci → teks JSON) */
declare const __GC_STATE: Record<string, string>;
/** user yang sedang login (disisipkan server lewat api/state.js); fitur = kode menu yang boleh dibuka */
/** Admin = semua; PPK (PPK / Bendahara), Pengawas (PML), Petugas (PCL) = templat hak; User = kustom */
type GcRole = "Admin" | "PPK" | "Pengawas" | "Petugas" | "User";
/** hak per menu: view (lihat), create (buat), edit (ubah/hapus), approve (setujui / kunci / finalisasi), export (unduh & ekspor) */
type RbAksi = "view" | "create" | "edit" | "approve" | "export";
/** menu editor: ada isian belum disimpan? · simpan (true = berhasil, boleh lanjut) · kembali ke keadaan baru / bersih */
interface NavEd { nama: string; dirty(): boolean; save(): boolean | Promise<boolean>; reset(): void; discard?(): void }
interface GcUser { username: string; role: GcRole; fitur: string[]; dibuat?: string; diubah?: string }
declare const __GC_USER: GcUser;

/* ---------- model data ---------- */
type RoleCode = "KEPALA" | "PLT" | "PPK" | "BEND";
interface Pegawai {
  kode: string; nama: string; nip?: string; pangkat?: string; gol?: string; jabatan?: string;
  roles?: RoleCode[];
}
/** Nilai isian surat tugas: teks dari form/Excel, angka hasil hitung, atau struktur bantu (_kampung, _pelExcl …). */
type FieldVal = string | number | boolean | null | undefined | object;
/** Satu surat tugas. Kunci mengikuti nama kolom template .docx / Excel (dinamis), jadi diindeks dengan string. */
interface StRecord {
  _id?: string; NO?: string | number; NoLengkap?: string; TGL_TERBIT_ST?: string; TGL_PERGI?: string; TGL_PULANG?: string;
  MAK?: string; kegiatan?: string; MAKSUD__TUJUAN?: string; TEMPAT_TUJUAN?: string; KD_NAMA_SPD?: string;
  [field: string]: any;   // kolom template dinamis (± 90 nama kolom berbeda dari .docx & Excel impor)
}
/** lokal = boleh untuk surat tugas Lokal (bila belum diatur: dari keterangan "Lokal") */
interface Kampung { distrik: string; kampung: string; tarif: number; ket?: string; lokal?: boolean }
interface Tarif { grup: string; nama: string; nilai: number | string }
interface KodeDB { groups: Record<string, string>; codes: { k: string; l?: number; d: string }[] }
interface PokItem { u: string; j: number; b: boolean; v?: number; s?: string; h?: number }
interface PokAkun {
  mak: string; keg: string; kegNama: string; ro: string; roNama: string; komp: string; kompNama: string; sub: string;
  akun: string; nama: string; pagu: number; blokir: number; sd?: string; items: PokItem[];
}
interface PokMeta { tahun?: string; satker?: string; alokasi?: number; tanggal?: string; src?: string; seed?: number; draft?: boolean; dasar?: string }
interface Pok { meta: PokMeta; akun: PokAkun[]; _v2?: boolean; _v3?: boolean }
interface Seed { pegawai: Pegawai[]; records: StRecord[]; kampung: Kampung[]; tarif: Tarif[]; kode: KodeDB; pok: Pok; pokY?: Record<string, Pok> }
/** Detil POK yang dipakai RPD/TUP/Revisi. */
interface Detil { key: string; a: PokAkun; u: string; j: number; blokir: boolean; v?: number; s?: string; h?: number }
type ToastType = "ok" | "warn" | "err" | "info";

/* ---------- tambahan pada objek bawaan ---------- */
interface Window { __app?: unknown }
interface HTMLInputElement { _dmy?: HTMLInputElement; _native?: HTMLInputElement }
interface HTMLElement { _h?: ReturnType<typeof setTimeout> }

/* ---------- Anggaran: RPD · TUP · Revisi ---------- */
/** RPD: kunci detil → 12 nilai bulanan */
type RpdDB = Record<string, number[]>;
/** keterangan RPD: kunci detil → 4 teks (per triwulan) */
type RpdKetDB = Record<string, string[]>;
interface TupPajak { dpp: number; ppnOn: boolean; ppnT: number; ppn: number; pphJ: string; pphT: number; pph: number }
/** det = detil POK tujuan (di MAK terpilih) yang menerima realisasi baris ini */
interface TupFields { nota?: string; spby?: string; kui?: string; sup?: string; mak?: string; det?: string; catat?: boolean; pajak?: boolean; pj?: TupPajak; [k: string]: string | boolean | TupPajak | undefined }
interface TupDup { id: string; src: string }
/** finalisasi TUP: RPD bulan itu diganti realisasi TUP; prev = nilai RPD sebelumnya (untuk dibatalkan) */
interface TupFinal { tgl: string; prev: Record<string, number>; total: number }
interface TupMonth {
  val: Record<string, number>; add: string[]; excl: string[]; tgl: string; ket: string;
  nama: Record<string, string>; kt: Record<string, string>; f: Record<string, TupFields>; dup: TupDup[]; fin?: TupFinal;
}
/** TUP per bulan (0–11); data lama bisa belum punya semua bagian → dilengkapi tupOf() */
type TupDB = Record<number, Partial<TupMonth>>;
/** supplier RPD per detil per BULAN (12 isian). t = teks tercatat; s = supplier yang dipilih / diketik;
    refs = tautan "st:<id>" / "rab:<id>" (boleh banyak); ref = tautan tunggal format lama */
interface RpdSup { t: string; ref?: string; refs?: string[]; s?: string[] }
type RpdSupDB = Record<string, RpdSup[]>;
/** RPD awal yang dikunci per bulan: total & nilai per detil (tanpa akun 51 — dasar TUP) */
interface RpdFin { tgl: string; total: number; val: Record<string, number> }
type RpdFinDB = Record<number, RpdFin>;
type RevStatus = "Diajukan" | "Disetujui" | "Ditolak";
interface Revisi {
  _id: string; tgl: string; key: string; mak: string; akun: string; namaLama: string; jmlLama: number;
  namaBaru: string; vol: number; sat: string; harga: number; jmlBaru: number; ket: string; status: RevStatus;
  /** "rab" = dibuat otomatis karena kebutuhan RAB melebihi pagu detil */
  auto?: "rab";
  /** true = usulan detil BARU di MAK ini (belum ada di POK); key = "baru:<MAK>#<id>" */
  baru?: boolean;
  /** nilai detil di POK saat permintaan dibuat (sebelum revisi) */
  volLama?: number; satLama?: string; hargaLama?: number;
  /** revisi untuk aplikasi: SAKTI, BOS, atau keduanya */
  sistem?: "SAKTI" | "BOS" | "SAKTI+BOS";
}
/* ---------- RAB (Rencana Anggaran Biaya) — menu Rencana ---------- */
type RabSec = "honor" | "bahan" | "pel" | "pemut" | "lokal" | "remote" | "sup" | "luar" | "lembur" | "modal" | "kantor";
/** baris biaya non-perjalanan: volume × harga (org = 1; data lama orang × volume dilebur ke volume), dibebankan ke satu detil POK; satX = satuan diketik bebas ("Lainnya") */
interface RabLine { id: string; sec: RabSec; uraian: string; org: number; vol: number; sat: string; harga: number; key: string; satX?: boolean;
  /** Belanja Lembur: nama pegawai yang lembur */ nama?: string;
  /** Belanja Modal: tarif PPN (%) & PPh (%) — dihitung dari DPP */ ppn?: number; pph?: number;
 }
type RabPeran = "Pengawas" | "Pendata" | "Pelaksana";
/** satu perjalanan dinas satu petugas (biaya dihitung dengan aturan Surat Tugas: SK transport, uang harian, inap) */
interface RabTrip {
  id: string; sec: RabSec; peran: RabPeran; c: string; nama: string; pml: string; kam: string[]; kamBad: string[];
  jenis: "Lokal" | "Remote" | "Translok+Uhar"; pergi: string; hari: number; hotel: number; hotelTarif: number; tr: number; key: string; ket: string;
  /** petugas belum ditentukan (pilihan RencanaPengawas / RencanaPetugas): dihitung biayanya, tetapi tidak bisa dijadikan surat tugas */ rencana?: "Pengawas" | "Petugas";
  /** urutan tampil lintasan otomatis (daftar keterangan) hasil tukar ↑↓ — tidak mengubah isi / harga dan tidak membuat lintasan berstatus disunting; dibuang bila kampung / hari berubah */ legOrd?: string[];
  /** nominal penginapan per malam yang diisi sendiri — hanya berlaku bila petugas berperan Kepala; kosong = tarif inap RAB */ inapNom?: number;
  /** lintasan & biaya transport yang disunting sendiri: [keterangan, nilai]; kosong = otomatis dari SK Transport */
  rute?: [string, number][];
  /** jadwal pengawas hasil "Sesuaikan jadwal pengawas": kampung (kunci) per hari; kosong = kampung dibagi rata sepanjang hari tugas */
  plan?: string[];
  /** pengawas: kampung petugas bawahan yang dipilih untuk diawasi (minimal 1); kosong = semua kampung petugasnya */
  pick?: string[];
}
interface RabDoc {
  _id: string; nama: string; ro: string; bln: number; uh: number | null; inap: number | null; dibuat: string;
  items: RabLine[]; trips: RabTrip[];
  /** bagian RAB yang dipilih pengguna (kosong / tidak ada = semua, data lama) */
  secs?: RabSec[];
  /** bulan selesai pelaksanaan (lintas bulan s.d. setahun); kosong = sama dengan bln */
  blnTo?: number;
  /** bulan mulai / selesai tiap BAGIAN (kolektif untuk semua baris bagian itu; 0–11, -1 = belum ditentukan); man = diatur sendiri, bukan otomatis dari tanggal perjalanan */
  blnSec?: Partial<Record<RabSec, { bln: number; blnTo: number; man?: boolean; mons?: number[] }>>;
  /** Jenis Kegiatan: "rutin" = BLN/TW/SUB (berulang; bulan pelaksanaan boleh beberapa bulan terpisah), kosong = SEMESTER/TAHUNAN */
  jk?: "rutin";
  /** BLN/TW/SUB: Banyak Rutinan Setahun per bagian Perjadin — Total Anggaran = rutin × Total RAB Perjadin */
  rutin?: Partial<Record<RabSec, number>>;
  /** jumlah yang pernah dimasukkan ke RPD (agar bisa diperbarui tanpa dobel) */
  rpdIn?: { key: string; m: number; v: number }[];
}
/** hasil autocomplete */
/** pilihan kotak pencarian; mitra → judul kelompok; ro/mak/maks → pilih RO lalu MAK */
interface AcItem { v: string; key?: string; html: string; score: number; mitra?: boolean; ro?: string; mak?: string | null; maks?: string[] }

/* ---------- Laporan Perjalanan Dinas (menu Surat Tugas › Laporan Perjalanan) ---------- */
/** satu hari pada tabel uraian: tanggal (dd Bulan yyyy), judul tebal, isi (baris "1." = sub-judul, "-"/"•" = butir) */
interface LapHari { tgl: string; judul: string; isi: string }
/** foto dokumentasi: berkas di /api/foto/lapdin-<laporan>-<id>; tanpa w/h = belum ada foto (kotak kosong di dokumen) */
interface LapFoto { id: string; cap: string; tgl: string; w?: number; h?: number; v?: number }
/** satu petugas di laporan kolektif: identitas + wilayah / kampung tugasnya */
interface LapTim { peg: string; nama: string; nip: string; jabatan: string; wil: string }
/** Laporan › Daftar Hadir (st.lapdin.hadir): diisi ke template Excel daftar_hadir.xlsx */
interface DhPeserta { n: string; j: string }
/** Laporan › Undangan (st.lapdin.undangan): diisi ke template Word undangan.docx; peserta → Lampiran "Daftar Petugas" */
/** Laporan Instruktur — Lampiran 1 (biodata), 4 (jadwal per hari), 5 (dokumentasi per judul hari; foto di /api/foto/lapdin-<laporan>-<foto>) */
interface InsPeserta { n: string; jk: string; nip: string; unit: string }
interface InsHari { hari: string; acara: { w: string; isi: string }[] }
interface InsDok { judul: string; foto: { id: string; w?: number; h?: number; v?: number }[] }
/** Laporan › Laporan Instruktur (st.lapdin.instr): laporan Inda/Innas/Intama dari ST Pelatihan → laporan_instruktur.docx (dari contoh laporan Inda terisi) */
interface InsDoc {
  kepada?: string; unit?: string; tempat?: string;
  peserta?: InsPeserta[]; nilai?: { n: string; v: string }[]; masalah?: { m: string; p: string }[]; jadwal?: InsHari[]; dok?: InsDok[];
  _id: string; recs?: string[]; peg: string;   // kode pegawai instruktur
  nama: string; kota: string; tgl: string; peran: "Intama" | "Innas" | "Inda"; kelas: "Innas" | "Inda" | "Petugas"; waktu: string; tembusan: string;
  /** ringkasan pelaksanaan (opsional) — dicetak sebagai paragraf sebelum "Demikian laporan …" */ ringkas?: string;
  dibuat: string; diubah: string;
}
/** Laporan › Laporan Pelatihan (st.lapdin.lpel): laporan penyelenggaraan pelatihan petugas dari ST Pelatihan → laporan_pelatihan.docx */
interface LpelDoc {
  _id: string; recs?: string[];
  unit: string; judul: string; tujuan: string; pj: string; teknis: string; lp: string; mk: string; tanggal: string; metode: string;
  kelas: string; peserta: string; jp: string; fasil: string; nilai: string; hasil: string; tindak: string;
  lamp: Record<string, boolean>;   // huruf lampiran A–J → terlampir
  dibuat: string; diubah: string;
}
interface UndDoc {
  _id: string; /** Surat Tugas jenis Pelatihan sumber petugas (_id); kosong/tidak ada = data lama */ recs?: string[]; nomor: string; tglSurat: string; kegiatan: string; penerima: string;   // tanggal = YYYY-MM-DD
  tgl1: string; tgl2: string; waktu: string; tempat: string; peserta: DhPeserta[]; kepala: string;
  dibuat: string; diubah: string;
}
interface DhDoc {
  _id: string; /** Surat Tugas jenis Pelatihan sumber peserta (_id); kosong/tidak ada = data lama */ recs?: string[]; judul: string; kegiatan: string; unit: string; tempat: string; tgl: string;   // tgl = YYYY-MM-DD
  peserta: DhPeserta[]; kepala: string; pembuat: string;   // kode pegawai penanda tangan
  dibuat: string; diubah: string;
}
interface LapDin {
  _id: string; recId: string; peg: string;
  /** laporan kolektif (ST Terlampir / lebih dari satu pelaksana): satu laporan untuk semua petugas, peg = "*" */
  tim?: LapTim[];
  /** NIP pegawai / Sobat ID mitra & jabatan — diisi dari Pegawai & Mitra saat surat tugas dipilih */
  nip?: string; jabatan?: string;
  nama: string; noSt: string; tglSt: string; kegiatan: string; tujuan: string; tglKeg: string;
  tempat: string; tgl: string; hari: LapHari[]; foto: LapFoto[]; dibuat: string; diubah: string;
  /** laporan dikunci (hak approve): tidak bisa diubah sampai dibuka lagi */
  kunci?: { oleh: string; tgl: string };
}

/* ---------- KAK (Kerangka Acuan Kerja) — tab Laporan › KAK; mengikuti template database/seed/template/kak.docx ---------- */
interface KakAgg { mak: string; nilai: number; ket: string }
interface KakDoc {
  _id: string; tahun: string;
  /** RO sumber KAK (kode RO di POK, mis. 2902.BMA.006); rab = id RAB lama (KAK sebelum bersumber RO) */ roKey?: string; rab?: string;
  /** tabel identitas */ kl: string; program: string; aktivitas: string; kro: string; ro: string; komponen: string; judul: string;
  /** bagian bernomor */ maksud: string; waktu: string; petugas: string; aggIntro: string; agg: KakAgg[]; keluaran: string;
  /** tanda tangan: kode pegawai PPK & penanggung jawab + jabatan penanggung jawab */ ppk: string; pj: string; pjJab: string;
  dibuat: string; diubah: string;
}
