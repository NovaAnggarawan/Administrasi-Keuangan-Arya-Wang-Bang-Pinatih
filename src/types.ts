import { Timestamp } from 'firebase/firestore';

export type UserRole = 'ADMIN' | 'PEMBACA';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Anggota {
  id: string;
  nomorAnggota: string;
  nama: string;
  alamatKelompok: string;
  telepon: string;
  statusAktif: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PinjamanWajibStatus = 'AKTIF' | 'LUNAS';
export interface PinjamanWajib {
  id: string;
  kodePinjaman: string;
  anggotaId: string;
  anggotaNama: string;
  pokokAwal: number;
  sisaPokok: number;
  sukuBungaPersen: number;
  tanggalMulai: string;
  tanggalLunas: string;
  status: PinjamanWajibStatus;
  keterangan: string;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PinjamanBebasStatus = 'AKTIF' | 'CICILAN' | 'LUNAS';
export interface PinjamanBebas {
  id: string;
  kodePinjaman: string;
  anggotaId: string;
  anggotaNama: string;
  pokokAwal: number;
  sisaPokok: number;
  sukuBungaPersen: number;
  tanggalPinjam: string;
  jatuhTempo: string;
  tanggalLunas: string;
  status: PinjamanBebasStatus;
  keterangan: string;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PeriodeStatus = 'AKTIF' | 'SELESAI';
export interface PeriodePembayaran {
  id: string;
  namaPeriode: string;
  tanggalRahina: string;
  tahun: number;
  periodeKe: number;
  status: PeriodeStatus;
  catatan: string;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type LoanType = 'WAJIB' | 'BEBAS';
export type TagihanStatus = 'BELUM_BAYAR' | 'CICILAN' | 'SUDAH_BAYAR';

export interface TagihanBunga {
  id: string;
  periodeId: string;
  periodeNama: string;
  tanggalRahina: string;
  loanType: LoanType;
  loanId: string;
  kodePinjaman: string;
  anggotaId: string;
  anggotaNama: string;
  dasarPokok: number;
  sukuBungaPersen: number;
  nominalBunga: number;
  bungaDibayar: number;
  sisaBunga: number;
  status: TagihanStatus;
  tanggalBayar: string;
  keterangan: string;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type JenisTransaksiBayar = 'BAYAR_BUNGA' | 'BAYAR_POKOK' | 'PELUNASAN' | 'GABUNGAN';
export interface Pembayaran {
  id: string;
  kodeTransaksi: string;
  tanggal: string;
  anggotaId: string;
  anggotaNama: string;
  jenisTransaksi: JenisTransaksiBayar;
  loanType: 'WAJIB' | 'BEBAS' | 'GABUNGAN';
  loanId: string;
  nominalPokokWajib: number;
  nominalBungaWajib: number;
  nominalPokokBebas: number;
  nominalBungaBebas: number;
  totalBayar: number;
  keterangan: string;
  dibatalkan: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export type KategoriKasMasuk =
  | 'BUNGA_WAJIB'
  | 'BUNGA_BEBAS'
  | 'POKOK_WAJIB'
  | 'POKOK_BEBAS'
  | 'IURAN'
  | 'LAINNYA';

export interface KasMasuk {
  id: string;
  tanggal: string;
  sumber: string;
  kategori: KategoriKasMasuk;
  anggotaId: string;
  anggotaNama: string;
  jumlah: number;
  keterangan: string;
  referensiPembayaranId: string;
  dibatalkan: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export type KategoriKasKeluar =
  | 'KEGIATAN_KELUARGA'
  | 'UPACARA_ADAT'
  | 'SOSIAL'
  | 'ADMINISTRASI'
  | 'BANTUAN_ANGGOTA'
  | 'LAINNYA';

export interface KasKeluar {
  id: string;
  tanggal: string;
  kategori: KategoriKasKeluar;
  keperluan: string;
  jumlah: number;
  keterangan: string;
  buktiRef: string;
  dibatalkan: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface SaldoKas {
  saldoAwal: number;
  totalKasMasuk: number;
  totalKasKeluar: number;
  saldoAkhir: number;
  updatedAt?: Timestamp;
  updatedBy: string;
}

export interface RiwayatTransaksi {
  id: string;
  tanggal: string;
  jenisAktivitas: string;
  entitas: string;
  referensiId: string;
  anggotaNama: string;
  nominal: number;
  keterangan: string;
  aktorEmail: string;
  isDemo: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface Pengaturan {
  namaOrganisasi: string;
  subjudul: string;
  saldoAwal: number;
  sukuBungaDefault: number;
  nextRahinaDate: string;
  nextRahinaLabel: string;
  namaKetua: string;
  namaBendahara: string;
  namaMengetahui: string;
  updatedAt?: Timestamp;
  updatedBy: string;
}

export interface AppDataState {
  anggota: Anggota[];
  pinjamanWajib: PinjamanWajib[];
  pinjamanBebas: PinjamanBebas[];
  periode: PeriodePembayaran[];
  tagihan: TagihanBunga[];
  pembayaran: Pembayaran[];
  kasMasuk: KasMasuk[];
  kasKeluar: KasKeluar[];
  riwayat: RiwayatTransaksi[];
  pengaturan: Pengaturan;
  users: UserProfile[];
}

export type JenisTransaksiKegiatan = 'PEMASUKAN' | 'PENGELUARAN';

export interface LaporanKegiatan {
  id: string;
  namaKegiatan: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  lokasi: string;
  penanggungJawab: string;
  saldoAwal: number;
  keterangan: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TransaksiKegiatan {
  id: string;
  kegiatanId: string;
  tanggal: string;
  jenis: JenisTransaksiKegiatan;
  uraian: string;
  jumlah: number;
  keterangan: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MenuId =
  | 'dashboard'
  | 'anggota'
  | 'pinjaman_wajib'
  | 'pinjaman_bebas'
  | 'periode'
  | 'kas_masuk'
  | 'kas_keluar'
  | 'laporan'
  | 'laporan_kegiatan'
  | 'riwayat'
  | 'pengaturan';

export const KATEGORI_KAS_MASUK_LABEL: Record<KategoriKasMasuk, string> = {
  BUNGA_WAJIB: 'Bunga Pinjaman Wajib',
  BUNGA_BEBAS: 'Bunga Pinjaman Bebas',
  POKOK_WAJIB: 'Pengembalian Pokok Wajib',
  POKOK_BEBAS: 'Pengembalian Pokok Bebas',
  IURAN: 'Iuran Anggota',
  LAINNYA: 'Pemasukan Lainnya',
};

export const KATEGORI_KAS_KELUAR_LABEL: Record<KategoriKasKeluar, string> = {
  KEGIATAN_KELUARGA: 'Kegiatan Keluarga',
  UPACARA_ADAT: 'Upacara Adat',
  SOSIAL: 'Sosial',
  ADMINISTRASI: 'Administrasi',
  BANTUAN_ANGGOTA: 'Bantuan Anggota',
  LAINNYA: 'Pengeluaran Lainnya',
};

export const STATUS_TAGIHAN_LABEL: Record<TagihanStatus, string> = {
  SUDAH_BAYAR: 'SUDAH BAYAR',
  BELUM_BAYAR: 'BELUM BAYAR',
  CICILAN: 'CICILAN / BELUM LUNAS',
};

export const DEFAULT_PENGATURAN: Pengaturan = {
  namaOrganisasi: 'Keuangan Keluarga Arya Wang Bang Pinatih',
  subjudul: 'Sistem Administrasi dan Pembukuan Keuangan Keluarga',
  saldoAwal: 0,
  sukuBungaDefault: 15,
  nextRahinaDate: '',
  nextRahinaLabel: 'Rahina Anggarkasih Julungwangi',
  namaKetua: '',
  namaBendahara: '',
  namaMengetahui: '',
  updatedBy: 'system',
};

export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const VALID_DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
