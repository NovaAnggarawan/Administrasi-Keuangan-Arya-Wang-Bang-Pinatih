import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  Anggota,
  DEFAULT_PENGATURAN,
  KasKeluar,
  KasMasuk,
  KategoriKasKeluar,
  KategoriKasMasuk,
  LoanType,
  Pembayaran,
  Pengaturan,
  PeriodePembayaran,
  PinjamanBebas,
  PinjamanWajib,
  TagihanBunga,
  UserProfile,
  UserRole,
} from '../types';
import { calculatePeriodInterest, isLoanEligibleForPeriod } from '../utils/finance';
import { clampStr, getTodayISO, makeId } from '../utils/format';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi pengguna belum aktif.');
  return uid;
}

function currentEmail(): string {
  return auth.currentUser?.email || 'pengurus@pinatih.local';
}

function addRiwayatToBatch(
  batch: ReturnType<typeof writeBatch>,
  entry: {
    tanggal: string;
    jenisAktivitas: string;
    entitas: string;
    referensiId: string;
    anggotaNama: string;
    nominal: number;
    keterangan: string;
    isDemo?: boolean;
  },
) {
  const uid = requireUid();
  const id = makeId('LOG');
  batch.set(doc(db, 'riwayat_transaksi', id), {
    tanggal: entry.tanggal,
    jenisAktivitas: clampStr(entry.jenisAktivitas, 64),
    entitas: clampStr(entry.entitas, 64),
    referensiId: clampStr(entry.referensiId, 128),
    anggotaNama: clampStr(entry.anggotaNama, 120),
    nominal: Math.max(0, Math.round(entry.nominal)),
    keterangan: clampStr(entry.keterangan, 500),
    aktorEmail: clampStr(currentEmail(), 160),
    isDemo: Boolean(entry.isDemo),
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
}

export async function ensureUserProfile(): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Silakan masuk dengan akun Google.');
  const userRef = doc(db, 'users', user.uid);
  const isBootstrapped =
    user.email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified === true;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      // Ensure bootstrapped admin keeps ADMIN role display
      if (isBootstrapped && data.role !== 'ADMIN') {
        await updateDoc(userRef, { role: 'ADMIN', updatedAt: serverTimestamp() });
        return { ...data, role: 'ADMIN' };
      }
      return data;
    }

    const newProfile: UserProfile = {
      uid: user.uid,
      email: clampStr(user.email, 160),
      displayName: clampStr(user.displayName || user.email.split('@')[0], 120),
      role: isBootstrapped ? 'ADMIN' : 'PEMBACA',
    };

    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateUserRole(targetUid: string, displayName: string, role: UserRole) {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      displayName: clampStr(displayName || 'Pengguna', 120),
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function syncSaldoKasDoc(
  saldoAwal: number,
  kasMasukList: KasMasuk[],
  kasKeluarList: KasKeluar[],
) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const totalMasuk = kasMasukList
    .filter((k) => !k.dibatalkan)
    .reduce((acc, k) => acc + k.jumlah, 0);
  const totalKeluar = kasKeluarList
    .filter((k) => !k.dibatalkan)
    .reduce((acc, k) => acc + k.jumlah, 0);
  try {
    await setDoc(doc(db, 'saldo_kas', 'terkini'), {
      saldoAwal: Math.max(0, Math.round(saldoAwal)),
      totalKasMasuk: Math.max(0, Math.round(totalMasuk)),
      totalKasKeluar: Math.max(0, Math.round(totalKeluar)),
      saldoAkhir: Math.round(saldoAwal + totalMasuk - totalKeluar),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'saldo_kas/terkini');
  }
}

export async function savePengaturan(data: Omit<Pengaturan, 'updatedAt' | 'updatedBy'>) {
  const uid = requireUid();
  try {
    await setDoc(doc(db, 'pengaturan', 'umum'), {
      namaOrganisasi: clampStr(data.namaOrganisasi || DEFAULT_PENGATURAN.namaOrganisasi, 140),
      subjudul: clampStr(data.subjudul || DEFAULT_PENGATURAN.subjudul, 180),
      saldoAwal: Math.max(0, Math.round(data.saldoAwal)),
      sukuBungaDefault: Math.min(100, Math.max(0, Number(data.sukuBungaDefault) || 15)),
      nextRahinaDate: clampStr(data.nextRahinaDate, 10),
      nextRahinaLabel: clampStr(data.nextRahinaLabel, 120),
      namaKetua: clampStr(data.namaKetua, 120),
      namaBendahara: clampStr(data.namaBendahara, 120),
      namaMengetahui: clampStr(data.namaMengetahui, 120),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'pengaturan/umum');
  }
}

// ---- ANGGOTA ----
export async function saveAnggota(
  input: {
    id?: string;
    nomorAnggota: string;
    nama: string;
    alamatKelompok: string;
    telepon: string;
    statusAktif: boolean;
  },
) {
  const uid = requireUid();
  const isNew = !input.id;
  const id = input.id || makeId('AGT');
  const batch = writeBatch(db);

  if (isNew) {
    batch.set(doc(db, 'anggota', id), {
      nomorAnggota: clampStr(input.nomorAnggota, 32),
      nama: clampStr(input.nama, 120),
      alamatKelompok: clampStr(input.alamatKelompok, 200),
      telepon: clampStr(input.telepon, 32),
      statusAktif: Boolean(input.statusAktif),
      isDemo: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(doc(db, 'anggota', id), {
      nomorAnggota: clampStr(input.nomorAnggota, 32),
      nama: clampStr(input.nama, 120),
      alamatKelompok: clampStr(input.alamatKelompok, 200),
      telepon: clampStr(input.telepon, 32),
      statusAktif: Boolean(input.statusAktif),
      updatedAt: serverTimestamp(),
    });
  }

  addRiwayatToBatch(batch, {
    tanggal: getTodayISO(),
    jenisAktivitas: isNew ? 'TAMBAH_ANGGOTA' : 'UBAH_ANGGOTA',
    entitas: 'Anggota',
    referensiId: id,
    anggotaNama: input.nama,
    nominal: 0,
    keterangan: isNew
      ? `Menambahkan anggota ${input.nomorAnggota} - ${input.nama}`
      : `Memperbarui data anggota ${input.nomorAnggota} - ${input.nama}`,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `anggota/${id}`);
  }
}

export async function deleteAnggota(anggota: Anggota) {
  try {
    await deleteDoc(doc(db, 'anggota', anggota.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `anggota/${anggota.id}`);
  }
}

// ---- PINJAMAN WAJIB ----
export async function createPinjamanWajib(input: {
  kodePinjaman: string;
  anggotaId: string;
  anggotaNama: string;
  pokokAwal: number;
  sukuBungaPersen: number;
  tanggalMulai: string;
  keterangan: string;
}) {
  const uid = requireUid();
  const id = makeId('PW');
  const pokok = Math.max(0, Math.round(input.pokokAwal));
  const rate = Math.min(100, Math.max(0, Number(input.sukuBungaPersen) || 15));
  const batch = writeBatch(db);

  batch.set(doc(db, 'pinjaman_wajib', id), {
    kodePinjaman: clampStr(input.kodePinjaman, 40),
    anggotaId: input.anggotaId,
    anggotaNama: clampStr(input.anggotaNama, 120),
    pokokAwal: pokok,
    sisaPokok: pokok,
    sukuBungaPersen: rate,
    tanggalMulai: input.tanggalMulai,
    tanggalLunas: '',
    status: pokok === 0 ? 'LUNAS' : 'AKTIF',
    keterangan: clampStr(input.keterangan, 400),
    isDemo: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  addRiwayatToBatch(batch, {
    tanggal: input.tanggalMulai,
    jenisAktivitas: 'TAMBAH_PINJAMAN_WAJIB',
    entitas: 'Pinjaman_Wajib',
    referensiId: id,
    anggotaNama: input.anggotaNama,
    nominal: pokok,
    keterangan: `Pinjaman wajib baru ${input.kodePinjaman} (bunga ${rate}% / 6 bulan)`,
  });

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `pinjaman_wajib/${id}`);
  }
}

// ---- PINJAMAN BEBAS ----
export async function createPinjamanBebas(input: {
  kodePinjaman: string;
  anggotaId: string;
  anggotaNama: string;
  pokokAwal: number;
  sukuBungaPersen: number;
  tanggalPinjam: string;
  jatuhTempo: string;
  keterangan: string;
}) {
  const uid = requireUid();
  const id = makeId('PB');
  const pokok = Math.max(0, Math.round(input.pokokAwal));
  const rate = Math.min(100, Math.max(0, Number(input.sukuBungaPersen) || 15));
  const batch = writeBatch(db);

  batch.set(doc(db, 'pinjaman_bebas', id), {
    kodePinjaman: clampStr(input.kodePinjaman, 40),
    anggotaId: input.anggotaId,
    anggotaNama: clampStr(input.anggotaNama, 120),
    pokokAwal: pokok,
    sisaPokok: pokok,
    sukuBungaPersen: rate,
    tanggalPinjam: input.tanggalPinjam,
    jatuhTempo: clampStr(input.jatuhTempo, 10),
    tanggalLunas: '',
    status: pokok === 0 ? 'LUNAS' : 'AKTIF',
    keterangan: clampStr(input.keterangan, 400),
    isDemo: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  addRiwayatToBatch(batch, {
    tanggal: input.tanggalPinjam,
    jenisAktivitas: 'TAMBAH_PINJAMAN_BEBAS',
    entitas: 'Pinjaman_Bebas',
    referensiId: id,
    anggotaNama: input.anggotaNama,
    nominal: pokok,
    keterangan: `Pinjaman bebas baru ${input.kodePinjaman} (bunga ${rate}% / 6 bulan)`,
  });

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `pinjaman_bebas/${id}`);
  }
}

export async function updatePinjamanKeterangan(
  loanType: LoanType,
  loanId: string,
  keterangan: string,
  sukuBungaPersen?: number,
) {
  const coll = loanType === 'WAJIB' ? 'pinjaman_wajib' : 'pinjaman_bebas';
  const payload: Record<string, unknown> = {
    keterangan: clampStr(keterangan, 400),
    updatedAt: serverTimestamp(),
  };
  if (typeof sukuBungaPersen === 'number' && sukuBungaPersen >= 0 && sukuBungaPersen <= 100) {
    payload.sukuBungaPersen = sukuBungaPersen;
  }
  try {
    await updateDoc(doc(db, coll, loanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${coll}/${loanId}`);
  }
}

// ---- PERIODE ENAM BULAN (RAHINA ANGGARKASIH JULUNGWANGI) ----
export async function createPeriodeAndGenerateBills(input: {
  namaPeriode: string;
  tanggalRahina: string;
  tahun: number;
  periodeKe: number;
  catatan: string;
  activeWajib: PinjamanWajib[];
  activeBebas: PinjamanBebas[];
  existingTagihan: TagihanBunga[];
  minMonths?: number;
}) {
  const uid = requireUid();
  const minMonths = typeof input.minMonths === 'number' ? input.minMonths : 6;
  const periodeId = makeId('PER');
  const batch = writeBatch(db);

  batch.set(doc(db, 'periode_pembayaran', periodeId), {
    namaPeriode: clampStr(input.namaPeriode, 100),
    tanggalRahina: input.tanggalRahina,
    tahun: Number(input.tahun),
    periodeKe: Number(input.periodeKe),
    status: 'AKTIF',
    catatan: clampStr(input.catatan, 400),
    isDemo: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Hasilkan tagihan bunga 15% untuk SEMUA pinjaman aktif (Wajib & Bebas) berdasarkan sisa pokok (tanpa bunga berbunga)
  let countGenerated = 0;
  let totalNominal = 0;

  const generateForLoan = (loan: PinjamanWajib | PinjamanBebas, loanType: LoanType) => {
    if (loan.status === 'LUNAS' || loan.sisaPokok <= 0) return;
    if (!isLoanEligibleForPeriod(loan, loanType, input.tanggalRahina, minMonths)) return;
    const alreadyExists = input.existingTagihan.some(
      (t) => t.periodeId === periodeId && t.loanId === loan.id && t.loanType === loanType,
    );
    if (alreadyExists) return;

    const bunga = calculatePeriodInterest(loan.sisaPokok, loan.sukuBungaPersen);
    const tagihanId = makeId('TGH');
    batch.set(doc(db, 'tagihan_bunga', tagihanId), {
      periodeId,
      periodeNama: clampStr(input.namaPeriode, 100),
      tanggalRahina: input.tanggalRahina,
      loanType,
      loanId: loan.id,
      kodePinjaman: loan.kodePinjaman,
      anggotaId: loan.anggotaId,
      anggotaNama: loan.anggotaNama,
      dasarPokok: loan.sisaPokok,
      sukuBungaPersen: loan.sukuBungaPersen,
      nominalBunga: bunga,
      bungaDibayar: 0,
      sisaBunga: bunga,
      status: 'BELUM_BAYAR',
      tanggalBayar: '',
      keterangan: '',
      isDemo: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    countGenerated++;
    totalNominal += bunga;
  };

  for (const w of input.activeWajib) generateForLoan(w, 'WAJIB');
  for (const b of input.activeBebas) generateForLoan(b, 'BEBAS');

  addRiwayatToBatch(batch, {
    tanggal: input.tanggalRahina,
    jenisAktivitas: 'BUAT_PERIODE',
    entitas: 'Periode_Pembayaran',
    referensiId: periodeId,
    anggotaNama: '',
    nominal: totalNominal,
    keterangan: `Membuka periode ${input.namaPeriode} (${countGenerated} tagihan bunga pinjaman aktif)`,
  });

  try {
    await batch.commit();
    return { periodeId, countGenerated, totalNominal };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `periode_pembayaran/${periodeId}`);
  }
}

export async function generateMissingBillsForPeriod(input: {
  periode: PeriodePembayaran;
  activeWajib: PinjamanWajib[];
  activeBebas: PinjamanBebas[];
  existingTagihan: TagihanBunga[];
  minMonths?: number;
}) {
  const uid = requireUid();
  const minMonths = typeof input.minMonths === 'number' ? input.minMonths : 6;
  const batch = writeBatch(db);
  let countGenerated = 0;

  const generateForLoan = (loan: PinjamanWajib | PinjamanBebas, loanType: LoanType) => {
    if (loan.status === 'LUNAS' || loan.sisaPokok <= 0) return;
    if (!isLoanEligibleForPeriod(loan, loanType, input.periode.tanggalRahina, minMonths)) return;
    const alreadyExists = input.existingTagihan.some(
      (t) => t.periodeId === input.periode.id && t.loanId === loan.id && t.loanType === loanType,
    );
    if (alreadyExists) return;

    const bunga = calculatePeriodInterest(loan.sisaPokok, loan.sukuBungaPersen);
    const tagihanId = makeId('TGH');
    batch.set(doc(db, 'tagihan_bunga', tagihanId), {
      periodeId: input.periode.id,
      periodeNama: input.periode.namaPeriode,
      tanggalRahina: input.periode.tanggalRahina,
      loanType,
      loanId: loan.id,
      kodePinjaman: loan.kodePinjaman,
      anggotaId: loan.anggotaId,
      anggotaNama: loan.anggotaNama,
      dasarPokok: loan.sisaPokok,
      sukuBungaPersen: loan.sukuBungaPersen,
      nominalBunga: bunga,
      bungaDibayar: 0,
      sisaBunga: bunga,
      status: 'BELUM_BAYAR',
      tanggalBayar: '',
      keterangan: '',
      isDemo: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    countGenerated++;
  };

  for (const w of input.activeWajib) generateForLoan(w, 'WAJIB');
  for (const b of input.activeBebas) generateForLoan(b, 'BEBAS');

  if (countGenerated === 0) return 0;

  addRiwayatToBatch(batch, {
    tanggal: getTodayISO(),
    jenisAktivitas: 'SINKRON_TAGIHAN',
    entitas: 'Periode_Pembayaran',
    referensiId: input.periode.id,
    anggotaNama: '',
    nominal: 0,
    keterangan: `Menambahkan ${countGenerated} tagihan bunga pinjaman aktif ke ${input.periode.namaPeriode}`,
  });

  try {
    await batch.commit();
    return countGenerated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'tagihan_bunga');
  }
}

export async function togglePeriodeStatus(periode: PeriodePembayaran) {
  const nextStatus = periode.status === 'AKTIF' ? 'SELESAI' : 'AKTIF';
  try {
    await updateDoc(doc(db, 'periode_pembayaran', periode.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `periode_pembayaran/${periode.id}`);
  }
}

// ---- TRANSAKSI PEMBAYARAN (TERPISAH POKOK vs BUNGA, ATOMIK) ----
export interface PaymentCommitInput {
  tanggal: string;
  anggotaId: string;
  anggotaNama: string;
  jenisTransaksi: 'BAYAR_BUNGA' | 'BAYAR_POKOK' | 'PELUNASAN' | 'GABUNGAN';
  keterangan: string;
  items: Array<{
    loan: PinjamanWajib | PinjamanBebas;
    loanType: LoanType;
    bayarPokok: number;
    bayarBunga: number;
    unpaidTagihan: TagihanBunga[];
    markLunas?: boolean;
  }>;
}

export async function commitPaymentTransaction(input: PaymentCommitInput) {
  const uid = requireUid();
  const batch = writeBatch(db);
  const pembayaranId = makeId('BYR');
  const kodeTransaksi = `TRX-${input.tanggal.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  let nominalPokokWajib = 0;
  let nominalBungaWajib = 0;
  let nominalPokokBebas = 0;
  let nominalBungaBebas = 0;

  for (const item of input.items) {
    const pAmt = Math.max(0, Math.round(item.bayarPokok));
    const bAmt = Math.max(0, Math.round(item.bayarBunga));
    if (pAmt === 0 && bAmt === 0) continue;

    if (item.loanType === 'WAJIB') {
      nominalPokokWajib += pAmt;
      nominalBungaWajib += bAmt;
    } else {
      nominalPokokBebas += pAmt;
      nominalBungaBebas += bAmt;
    }

    // 1. Alokasikan pembayaran bunga secara FIFO (tunggakan terlama terlebih dahulu)
    let remainingInterest = bAmt;
    const sortedBills = [...item.unpaidTagihan]
      .filter((t) => t.sisaBunga > 0)
      .sort((a, b) => a.tanggalRahina.localeCompare(b.tanggalRahina));

    let totalRemainingAfterPayment = sortedBills.reduce((acc, t) => acc + t.sisaBunga, 0);

    for (const bill of sortedBills) {
      if (remainingInterest <= 0) break;
      const applied = Math.min(remainingInterest, bill.sisaBunga);
      const nextDibayar = bill.bungaDibayar + applied;
      const nextSisa = Math.max(0, bill.nominalBunga - nextDibayar);
      const nextStatus = nextSisa === 0 ? 'SUDAH_BAYAR' : 'CICILAN';

      batch.update(doc(db, 'tagihan_bunga', bill.id), {
        bungaDibayar: nextDibayar,
        sisaBunga: nextSisa,
        status: nextStatus,
        tanggalBayar: input.tanggal,
        keterangan: clampStr(input.keterangan || bill.keterangan, 300),
        updatedAt: serverTimestamp(),
      });

      remainingInterest -= applied;
      totalRemainingAfterPayment -= applied;
    }

    // 2. Perbarui pokok pinjaman & status pinjaman (bunga TIDAK mengurangi pokok!)
    const nextSisaPokok = Math.max(0, item.loan.sisaPokok - pAmt);
    const isNowLunas =
      item.markLunas || (nextSisaPokok === 0 && totalRemainingAfterPayment <= 0);
    const coll = item.loanType === 'WAJIB' ? 'pinjaman_wajib' : 'pinjaman_bebas';

    if (item.loanType === 'WAJIB') {
      batch.update(doc(db, coll, item.loan.id), {
        sisaPokok: nextSisaPokok,
        status: isNowLunas ? 'LUNAS' : 'AKTIF',
        tanggalLunas: isNowLunas ? input.tanggal : '',
        updatedAt: serverTimestamp(),
      });
    } else {
      const nextStatus = isNowLunas
        ? 'LUNAS'
        : nextSisaPokok < item.loan.pokokAwal
          ? 'CICILAN'
          : 'AKTIF';
      batch.update(doc(db, coll, item.loan.id), {
        sisaPokok: nextSisaPokok,
        status: nextStatus,
        tanggalLunas: isNowLunas ? input.tanggal : '',
        updatedAt: serverTimestamp(),
      });
    }

    // 3. Catat Kas Masuk TERPISAH (pokok vs bunga) dengan referensiPembayaranId agar tidak ganda!
    if (pAmt > 0) {
      const kat: KategoriKasMasuk = item.loanType === 'WAJIB' ? 'POKOK_WAJIB' : 'POKOK_BEBAS';
      batch.set(doc(db, 'kas_masuk', makeId('KM')), {
        tanggal: input.tanggal,
        sumber: `Pengembalian Pokok (${item.loan.kodePinjaman})`,
        kategori: kat,
        anggotaId: input.anggotaId,
        anggotaNama: clampStr(input.anggotaNama, 120),
        jumlah: pAmt,
        keterangan: clampStr(
          input.keterangan || `Pengembalian pokok ${item.loanType.toLowerCase()} ${item.loan.kodePinjaman}`,
          400,
        ),
        referensiPembayaranId: pembayaranId,
        dibatalkan: false,
        isDemo: false,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
    if (bAmt > 0) {
      const kat: KategoriKasMasuk = item.loanType === 'WAJIB' ? 'BUNGA_WAJIB' : 'BUNGA_BEBAS';
      batch.set(doc(db, 'kas_masuk', makeId('KM')), {
        tanggal: input.tanggal,
        sumber: `Pembayaran Bunga (${item.loan.kodePinjaman})`,
        kategori: kat,
        anggotaId: input.anggotaId,
        anggotaNama: clampStr(input.anggotaNama, 120),
        jumlah: bAmt,
        keterangan: clampStr(
          input.keterangan || `Pembayaran bunga ${item.loanType.toLowerCase()} ${item.loan.kodePinjaman}`,
          400,
        ),
        referensiPembayaranId: pembayaranId,
        dibatalkan: false,
        isDemo: false,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
  }

  const totalBayar =
    nominalPokokWajib + nominalBungaWajib + nominalPokokBebas + nominalBungaBebas;

  if (totalBayar <= 0) {
    throw new Error('Nominal pembayaran harus lebih dari Rp0.');
  }

  const distinctTypes = new Set(
    input.items.filter((i) => i.bayarPokok > 0 || i.bayarBunga > 0).map((i) => i.loanType),
  );
  const loanTypeHeader: 'WAJIB' | 'BEBAS' | 'GABUNGAN' =
    distinctTypes.size > 1 ? 'GABUNGAN' : distinctTypes.has('WAJIB') ? 'WAJIB' : 'BEBAS';

  batch.set(doc(db, 'pembayaran', pembayaranId), {
    kodeTransaksi,
    tanggal: input.tanggal,
    anggotaId: input.anggotaId,
    anggotaNama: clampStr(input.anggotaNama, 120),
    jenisTransaksi: input.jenisTransaksi,
    loanType: loanTypeHeader,
    loanId: input.items.length === 1 ? input.items[0].loan.id : '',
    nominalPokokWajib,
    nominalBungaWajib,
    nominalPokokBebas,
    nominalBungaBebas,
    totalBayar,
    keterangan: clampStr(input.keterangan, 400),
    dibatalkan: false,
    isDemo: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });

  addRiwayatToBatch(batch, {
    tanggal: input.tanggal,
    jenisAktivitas: input.jenisTransaksi,
    entitas: 'Pembayaran',
    referensiId: pembayaranId,
    anggotaNama: input.anggotaNama,
    nominal: totalBayar,
    keterangan: `${kodeTransaksi}: Pokok W=${nominalPokokWajib}, Bunga W=${nominalBungaWajib}, Pokok B=${nominalPokokBebas}, Bunga B=${nominalBungaBebas}. ${input.keterangan || ''}`.trim(),
  });

  try {
    await batch.commit();
    return { pembayaranId, kodeTransaksi, totalBayar };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `pembayaran/${pembayaranId}`);
  }
}

// ---- KAS MASUK MANUAL ----
export async function saveKasMasukManual(input: {
  tanggal: string;
  sumber: string;
  kategori: KategoriKasMasuk;
  anggotaId: string;
  anggotaNama: string;
  jumlah: number;
  keterangan: string;
}) {
  const uid = requireUid();
  const id = makeId('KM');
  const amt = Math.max(0, Math.round(input.jumlah));
  if (amt <= 0) throw new Error('Jumlah pemasukan harus lebih dari Rp0.');

  const batch = writeBatch(db);
  batch.set(doc(db, 'kas_masuk', id), {
    tanggal: input.tanggal,
    sumber: clampStr(input.sumber, 120),
    kategori: input.kategori,
    anggotaId: clampStr(input.anggotaId, 128),
    anggotaNama: clampStr(input.anggotaNama, 120),
    jumlah: amt,
    keterangan: clampStr(input.keterangan, 400),
    referensiPembayaranId: '',
    dibatalkan: false,
    isDemo: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });

  addRiwayatToBatch(batch, {
    tanggal: input.tanggal,
    jenisAktivitas: 'KAS_MASUK_MANUAL',
    entitas: 'Kas_Masuk',
    referensiId: id,
    anggotaNama: input.anggotaNama,
    nominal: amt,
    keterangan: `${input.sumber} — ${input.keterangan || input.kategori}`,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `kas_masuk/${id}`);
  }
}

export async function cancelKasMasuk(item: KasMasuk, allKasMasuk: KasMasuk[]) {
  const batch = writeBatch(db);
  if (item.referensiPembayaranId) {
    // Batalkan seluruh kas masuk terkait referensi pembayaran yang sama agar tidak berat sebelah
    const linked = allKasMasuk.filter(
      (k) => k.referensiPembayaranId === item.referensiPembayaranId && !k.dibatalkan,
    );
    for (const lk of linked) {
      batch.update(doc(db, 'kas_masuk', lk.id), {
        dibatalkan: true,
        keterangan: clampStr(`[DIBATALKAN] ${lk.keterangan}`, 400),
      });
    }
    batch.update(doc(db, 'pembayaran', item.referensiPembayaranId), {
      dibatalkan: true,
      keterangan: clampStr(`[DIBATALKAN dari Kas Masuk]`, 400),
    });
  } else {
    batch.update(doc(db, 'kas_masuk', item.id), {
      dibatalkan: true,
      keterangan: clampStr(`[DIBATALKAN] ${item.keterangan}`, 400),
    });
  }

  addRiwayatToBatch(batch, {
    tanggal: getTodayISO(),
    jenisAktivitas: 'BATAL_KAS_MASUK',
    entitas: 'Kas_Masuk',
    referensiId: item.id,
    anggotaNama: item.anggotaNama,
    nominal: item.jumlah,
    keterangan: `Membatalkan kas masuk: ${item.sumber}`,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `kas_masuk/${item.id}`);
  }
}

// ---- KAS KELUAR ----
export async function saveKasKeluar(input: {
  id?: string;
  tanggal: string;
  kategori: KategoriKasKeluar;
  keperluan: string;
  jumlah: number;
  keterangan: string;
  buktiRef: string;
}) {
  const uid = requireUid();
  const isNew = !input.id;
  const id = input.id || makeId('KK');
  const amt = Math.max(0, Math.round(input.jumlah));
  if (amt <= 0) throw new Error('Jumlah pengeluaran harus lebih dari Rp0.');

  const batch = writeBatch(db);
  if (isNew) {
    batch.set(doc(db, 'kas_keluar', id), {
      tanggal: input.tanggal,
      kategori: input.kategori,
      keperluan: clampStr(input.keperluan, 160),
      jumlah: amt,
      keterangan: clampStr(input.keterangan, 400),
      buktiRef: clampStr(input.buktiRef, 200),
      dibatalkan: false,
      isDemo: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.update(doc(db, 'kas_keluar', id), {
      tanggal: input.tanggal,
      kategori: input.kategori,
      keperluan: clampStr(input.keperluan, 160),
      jumlah: amt,
      keterangan: clampStr(input.keterangan, 400),
      buktiRef: clampStr(input.buktiRef, 200),
    });
  }

  addRiwayatToBatch(batch, {
    tanggal: input.tanggal,
    jenisAktivitas: isNew ? 'KAS_KELUAR' : 'UBAH_KAS_KELUAR',
    entitas: 'Kas_Keluar',
    referensiId: id,
    anggotaNama: '',
    nominal: amt,
    keterangan: `${input.keperluan} — ${input.keterangan || input.kategori}`,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `kas_keluar/${id}`);
  }
}

export async function cancelKasKeluar(item: KasKeluar) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'kas_keluar', item.id), {
    dibatalkan: true,
    keterangan: clampStr(`[DIBATALKAN] ${item.keterangan}`, 400),
  });

  addRiwayatToBatch(batch, {
    tanggal: getTodayISO(),
    jenisAktivitas: 'BATAL_KAS_KELUAR',
    entitas: 'Kas_Keluar',
    referensiId: item.id,
    anggotaNama: '',
    nominal: item.jumlah,
    keterangan: `Membatalkan pengeluaran: ${item.keperluan}`,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `kas_keluar/${item.id}`);
  }
}

// ---- DATA DEMONSTRASI (OPSIONAL & DAPAT DIHAPUS) ----
export async function loadDemoData() {
  const uid = requireUid();
  const batch = writeBatch(db);
  const today = getTodayISO();

  const demoMembers = [
    { id: 'DEMO-AGT-1', nomorAnggota: 'AWBP-001', nama: 'I Gusti Ngurah Made Surya', alamatKelompok: 'Banjar Tengah, Dadia Kawan', telepon: '081234560001' },
    { id: 'DEMO-AGT-2', nomorAnggota: 'AWBP-002', nama: 'I Gusti Ayu Putu Ratna Dewi', alamatKelompok: 'Banjar Tengah, Dadia Kawan', telepon: '081234560002' },
    { id: 'DEMO-AGT-3', nomorAnggota: 'AWBP-003', nama: 'I Gusti Bagus Nyoman Adi', alamatKelompok: 'Banjar Timur, Dadia Kangin', telepon: '081234560003' },
    { id: 'DEMO-AGT-4', nomorAnggota: 'AWBP-004', nama: 'I Gusti Agung Ketut Dharma', alamatKelompok: 'Banjar Selatan, Dadia Kelod', telepon: '081234560004' },
    { id: 'DEMO-AGT-5', nomorAnggota: 'AWBP-005', nama: 'I Gusti Ayu Komang Sari', alamatKelompok: 'Banjar Utara, Dadia Kaja', telepon: '081234560005' },
  ];

  for (const m of demoMembers) {
    batch.set(doc(db, 'anggota', m.id), {
      nomorAnggota: m.nomorAnggota,
      nama: m.nama,
      alamatKelompok: m.alamatKelompok,
      telepon: m.telepon,
      statusAktif: true,
      isDemo: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Pinjaman Wajib (semua contoh bunga 15% per 6 bulan)
  const wajibLoans = [
    { id: 'DEMO-PW-1', kode: 'PW-2026-001', a: demoMembers[0], pokok: 2000000, sisa: 2000000, tgl: '2026-01-10', ket: 'Pinjaman wajib keluarga (data contoh)' },
    { id: 'DEMO-PW-2', kode: 'PW-2026-002', a: demoMembers[1], pokok: 1500000, sisa: 1500000, tgl: '2026-01-10', ket: 'Pinjaman wajib keluarga (data contoh)' },
    { id: 'DEMO-PW-3', kode: 'PW-2026-003', a: demoMembers[2], pokok: 1000000, sisa: 1000000, tgl: '2026-01-10', ket: 'Pinjaman wajib keluarga (data contoh)' },
    { id: 'DEMO-PW-4', kode: 'PW-2026-004', a: demoMembers[3], pokok: 2000000, sisa: 2000000, tgl: '2026-01-10', ket: 'Pinjaman wajib keluarga (data contoh)' },
  ];

  for (const pw of wajibLoans) {
    batch.set(doc(db, 'pinjaman_wajib', pw.id), {
      kodePinjaman: pw.kode,
      anggotaId: pw.a.id,
      anggotaNama: pw.a.nama,
      pokokAwal: pw.pokok,
      sisaPokok: pw.sisa,
      sukuBungaPersen: 15,
      tanggalMulai: pw.tgl,
      tanggalLunas: '',
      status: 'AKTIF',
      keterangan: pw.ket,
      isDemo: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Pinjaman Bebas (juga bunga 15% per 6 bulan)
  batch.set(doc(db, 'pinjaman_bebas', 'DEMO-PB-1'), {
    kodePinjaman: 'PB-2026-001',
    anggotaId: demoMembers[0].id,
    anggotaNama: demoMembers[0].nama,
    pokokAwal: 3000000,
    sisaPokok: 2000000,
    sukuBungaPersen: 15,
    tanggalPinjam: '2026-02-15',
    jatuhTempo: '2026-12-20',
    tanggalLunas: '',
    status: 'CICILAN',
    keterangan: 'Kebutuhan pendidikan keluarga (data contoh)',
    isDemo: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'pinjaman_bebas', 'DEMO-PB-2'), {
    kodePinjaman: 'PB-2026-002',
    anggotaId: demoMembers[4].id,
    anggotaNama: demoMembers[4].nama,
    pokokAwal: 1500000,
    sisaPokok: 1500000,
    sukuBungaPersen: 15,
    tanggalPinjam: '2026-03-01',
    jatuhTempo: '2026-12-25',
    tanggalLunas: '',
    status: 'AKTIF',
    keterangan: 'Modal usaha keluarga (data contoh)',
    isDemo: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 1 Periode Rahina Anggarkasih Julungwangi contoh
  batch.set(doc(db, 'periode_pembayaran', 'DEMO-PER-1'), {
    namaPeriode: 'Rahina Anggarkasih Julungwangi 2026 (Contoh)',
    tanggalRahina: '2026-09-22',
    tahun: 2026,
    periodeKe: 1,
    status: 'AKTIF',
    catatan: 'Periode demonstrasi untuk simulasi perhitungan bunga 15%. Sesuaikan tanggal berdasarkan kalender Bali resmi.',
    isDemo: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Tagihan bunga contoh
  const demoBills = [
    { id: 'DEMO-TGH-1', loanId: 'DEMO-PW-1', type: 'WAJIB', kode: 'PW-2026-001', a: demoMembers[0], dasar: 2000000, dibayar: 300000, status: 'SUDAH_BAYAR', tglBayar: '2026-09-22' },
    { id: 'DEMO-TGH-2', loanId: 'DEMO-PW-2', type: 'WAJIB', kode: 'PW-2026-002', a: demoMembers[1], dasar: 1500000, dibayar: 100000, status: 'CICILAN', tglBayar: '2026-09-24' },
    { id: 'DEMO-TGH-3', loanId: 'DEMO-PW-3', type: 'WAJIB', kode: 'PW-2026-003', a: demoMembers[2], dasar: 1000000, dibayar: 0, status: 'BELUM_BAYAR', tglBayar: '' },
    { id: 'DEMO-TGH-4', loanId: 'DEMO-PW-4', type: 'WAJIB', kode: 'PW-2026-004', a: demoMembers[3], dasar: 2000000, dibayar: 0, status: 'BELUM_BAYAR', tglBayar: '' },
    { id: 'DEMO-TGH-5', loanId: 'DEMO-PB-1', type: 'BEBAS', kode: 'PB-2026-001', a: demoMembers[0], dasar: 2000000, dibayar: 300000, status: 'SUDAH_BAYAR', tglBayar: '2026-09-22' },
    { id: 'DEMO-TGH-6', loanId: 'DEMO-PB-2', type: 'BEBAS', kode: 'PB-2026-002', a: demoMembers[4], dasar: 1500000, dibayar: 0, status: 'BELUM_BAYAR', tglBayar: '' },
  ];

  for (const b of demoBills) {
    const nominal = Math.round(b.dasar * 0.15);
    batch.set(doc(db, 'tagihan_bunga', b.id), {
      periodeId: 'DEMO-PER-1',
      periodeNama: 'Rahina Anggarkasih Julungwangi 2026 (Contoh)',
      tanggalRahina: '2026-09-22',
      loanType: b.type,
      loanId: b.loanId,
      kodePinjaman: b.kode,
      anggotaId: b.a.id,
      anggotaNama: b.a.nama,
      dasarPokok: b.dasar,
      sukuBungaPersen: 15,
      nominalBunga: nominal,
      bungaDibayar: b.dibayar,
      sisaBunga: nominal - b.dibayar,
      status: b.status,
      tanggalBayar: b.tglBayar,
      keterangan: 'Data demonstrasi',
      isDemo: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Kas Masuk contoh (terpisah pokok vs bunga!)
  const demoMasuk = [
    { id: 'DEMO-KM-1', tgl: '2026-06-15', sumber: 'Pengembalian Pokok (PB-2026-001)', kat: 'POKOK_BEBAS', a: demoMembers[0], jml: 1000000, ket: 'Cicilan pokok pinjaman bebas (contoh)', ref: '' },
    { id: 'DEMO-KM-2', tgl: '2026-09-22', sumber: 'Pembayaran Bunga (PW-2026-001)', kat: 'BUNGA_WAJIB', a: demoMembers[0], jml: 300000, ket: 'Bunga 15% Rahina Anggarkasih Julungwangi (contoh)', ref: '' },
    { id: 'DEMO-KM-3', tgl: '2026-09-22', sumber: 'Pembayaran Bunga (PB-2026-001)', kat: 'BUNGA_BEBAS', a: demoMembers[0], jml: 300000, ket: 'Bunga 15% atas sisa pokok Rp2.000.000 (contoh)', ref: '' },
    { id: 'DEMO-KM-4', tgl: '2026-09-24', sumber: 'Cicilan Bunga (PW-2026-002)', kat: 'BUNGA_WAJIB', a: demoMembers[1], jml: 100000, ket: 'Cicilan bunga periode 2026 (contoh)', ref: '' },
    { id: 'DEMO-KM-5', tgl: '2026-10-05', sumber: 'Iuran Kas Keluarga', kat: 'IURAN', a: demoMembers[2], jml: 500000, ket: 'Iuran rutin keluarga besar (contoh)', ref: '' },
  ];

  for (const km of demoMasuk) {
    batch.set(doc(db, 'kas_masuk', km.id), {
      tanggal: km.tgl,
      sumber: km.sumber,
      kategori: km.kat,
      anggotaId: km.a.id,
      anggotaNama: km.a.nama,
      jumlah: km.jml,
      keterangan: km.ket,
      referensiPembayaranId: km.ref,
      dibatalkan: false,
      isDemo: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  }

  // Kas Keluar contoh
  const demoKeluar = [
    { id: 'DEMO-KK-1', tgl: '2026-07-20', kat: 'UPACARA_ADAT', kep: 'Banten Pujawali Merajan Agung', jml: 1250000, ket: 'Sarana upacara adat keluarga (contoh)', bukti: 'KWT-001' },
    { id: 'DEMO-KK-2', tgl: '2026-08-18', kat: 'SOSIAL', kep: 'Santunan Suka Duka Keluarga', jml: 500000, ket: 'Kegiatan sosial keluarga (contoh)', bukti: 'KWT-002' },
    { id: 'DEMO-KK-3', tgl: '2026-10-12', kat: 'ADMINISTRASI', kep: 'Buku Kas & Alat Tulis Rapat', jml: 150000, ket: 'Perlengkapan administrasi pengurus (contoh)', bukti: 'KWT-003' },
  ];

  for (const kk of demoKeluar) {
    batch.set(doc(db, 'kas_keluar', kk.id), {
      tanggal: kk.tgl,
      kategori: kk.kat,
      keperluan: kk.kep,
      jumlah: kk.jml,
      keterangan: kk.ket,
      buktiRef: kk.bukti,
      dibatalkan: false,
      isDemo: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  }

  // Set default saldo awal demo if not yet configured
  batch.set(doc(db, 'pengaturan', 'umum'), {
    namaOrganisasi: DEFAULT_PENGATURAN.namaOrganisasi,
    subjudul: DEFAULT_PENGATURAN.subjudul,
    saldoAwal: 15000000,
    sukuBungaDefault: 15,
    nextRahinaDate: '2026-09-22',
    nextRahinaLabel: 'Rahina Anggarkasih Julungwangi 2026 (Contoh)',
    namaKetua: 'I Gusti Ngurah Agung',
    namaBendahara: 'I Gusti Ayu Made Lestari',
    namaMengetahui: 'Penglingsir Dadia Pinatih',
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  addRiwayatToBatch(batch, {
    tanggal: today,
    jenisAktivitas: 'MUAT_DATA_DEMO',
    entitas: 'Sistem',
    referensiId: 'DEMO',
    anggotaNama: '',
    nominal: 0,
    keterangan: 'Memuat data demonstrasi (dapat dihapus kapan saja melalui menu Pengaturan)',
    isDemo: true,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed');
  }
}

export async function clearDemoData() {
  const collections = [
    'anggota',
    'pinjaman_wajib',
    'pinjaman_bebas',
    'periode_pembayaran',
    'tagihan_bunga',
    'pembayaran',
    'kas_masuk',
    'kas_keluar',
    'riwayat_transaksi',
  ];

  try {
    let count = 0;
    for (const coll of collections) {
      const q = query(collection(db, coll), where('isDemo', '==', true));
      const snap = await getDocs(q);
      count += await deleteDocsInChunks(snap.docs.map((d) => d.ref));
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'clear_demo_data');
  }
}

async function deleteDocsInChunks(refs: Array<ReturnType<typeof doc>>): Promise<number> {
  const CHUNK_SIZE = 400;
  let total = 0;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const chunk = refs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const ref of chunk) batch.delete(ref);
    await batch.commit();
    total += chunk.length;
  }
  return total;
}

// ---- HAPUS DATA 1 PER SATU ----
export async function deletePinjaman(loanType: LoanType, loan: PinjamanWajib | PinjamanBebas) {
  const coll = loanType === 'WAJIB' ? 'pinjaman_wajib' : 'pinjaman_bebas';
  try {
    // Hapus juga tagihan bunga terkait pinjaman ini agar tidak meninggalkan tagihan yatim
    const billSnap = await getDocs(
      query(
        collection(db, 'tagihan_bunga'),
        where('loanId', '==', loan.id),
        where('loanType', '==', loanType),
      ),
    );
    const refs = [doc(db, coll, loan.id), ...billSnap.docs.map((d) => d.ref)];
    await deleteDocsInChunks(refs);

    const logBatch = writeBatch(db);
    addRiwayatToBatch(logBatch, {
      tanggal: getTodayISO(),
      jenisAktivitas: loanType === 'WAJIB' ? 'HAPUS_PINJAMAN_WAJIB' : 'HAPUS_PINJAMAN_BEBAS',
      entitas: loanType === 'WAJIB' ? 'Pinjaman_Wajib' : 'Pinjaman_Bebas',
      referensiId: loan.id,
      anggotaNama: loan.anggotaNama,
      nominal: loan.sisaPokok,
      keterangan: `Menghapus pinjaman ${loan.kodePinjaman} beserta ${billSnap.size} tagihan terkait`,
    });
    await logBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${coll}/${loan.id}`);
  }
}

export async function deletePeriodeAndBills(periode: PeriodePembayaran) {
  try {
    const billSnap = await getDocs(
      query(collection(db, 'tagihan_bunga'), where('periodeId', '==', periode.id)),
    );
    const refs = [
      doc(db, 'periode_pembayaran', periode.id),
      ...billSnap.docs.map((d) => d.ref),
    ];
    await deleteDocsInChunks(refs);

    const logBatch = writeBatch(db);
    addRiwayatToBatch(logBatch, {
      tanggal: getTodayISO(),
      jenisAktivitas: 'HAPUS_PERIODE',
      entitas: 'Periode_Pembayaran',
      referensiId: periode.id,
      anggotaNama: '',
      nominal: 0,
      keterangan: `Menghapus periode ${periode.namaPeriode} beserta ${billSnap.size} tagihan bunga`,
    });
    await logBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `periode_pembayaran/${periode.id}`);
  }
}

export async function deleteTagihanBunga(tagihan: TagihanBunga) {
  try {
    await deleteDoc(doc(db, 'tagihan_bunga', tagihan.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tagihan_bunga/${tagihan.id}`);
  }
}

export async function deleteMultipleTagihanBunga(bills: TagihanBunga[]) {
  if (bills.length === 0) return 0;
  try {
    const refs = bills.map((b) => doc(db, 'tagihan_bunga', b.id));
    await deleteDocsInChunks(refs);
    return bills.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'tagihan_bunga');
  }
}

export async function deleteKasMasukPermanent(item: KasMasuk) {
  try {
    await deleteDoc(doc(db, 'kas_masuk', item.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `kas_masuk/${item.id}`);
  }
}

export async function deleteKasKeluarPermanent(item: KasKeluar) {
  try {
    await deleteDoc(doc(db, 'kas_keluar', item.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `kas_keluar/${item.id}`);
  }
}

export async function deleteRiwayatItem(id: string) {
  try {
    await deleteDoc(doc(db, 'riwayat_transaksi', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `riwayat_transaksi/${id}`);
  }
}

// ---- HAPUS SEMUA DATA PER KATEGORI / RESET TOTAL ----
export async function deleteAllInCollection(collectionName: string): Promise<number> {
  try {
    const snap = await getDocs(collection(db, collectionName));
    return await deleteDocsInChunks(snap.docs.map((d) => d.ref));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, collectionName);
  }
}

export async function resetAllApplicationData(): Promise<number> {
  const uid = requireUid();
  const collections = [
    'anggota',
    'pinjaman_wajib',
    'pinjaman_bebas',
    'periode_pembayaran',
    'tagihan_bunga',
    'pembayaran',
    'kas_masuk',
    'kas_keluar',
    'saldo_kas',
    'riwayat_transaksi',
  ];

  try {
    let totalDeleted = 0;
    for (const coll of collections) {
      const snap = await getDocs(collection(db, coll));
      totalDeleted += await deleteDocsInChunks(snap.docs.map((d) => d.ref));
    }
    // Reset saldoAwal ke 0 tanpa menghapus identitas organisasi
    const pengSnap = await getDoc(doc(db, 'pengaturan', 'umum'));
    const existingSettings = pengSnap.exists() ? (pengSnap.data() as Pengaturan) : DEFAULT_PENGATURAN;
    await setDoc(doc(db, 'pengaturan', 'umum'), {
      namaOrganisasi: existingSettings.namaOrganisasi || DEFAULT_PENGATURAN.namaOrganisasi,
      subjudul: existingSettings.subjudul || DEFAULT_PENGATURAN.subjudul,
      saldoAwal: 0,
      sukuBungaDefault: existingSettings.sukuBungaDefault || 15,
      nextRahinaDate: '',
      nextRahinaLabel: existingSettings.nextRahinaLabel || 'Rahina Anggarkasih Julungwangi',
      namaKetua: existingSettings.namaKetua || '',
      namaBendahara: existingSettings.namaBendahara || '',
      namaMengetahui: existingSettings.namaMengetahui || '',
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    return totalDeleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'reset_all_data');
  }
}

// ---- BAYAR LUNAS 1 KLIK GABUNGAN PERIODE (WAJIB + BEBAS) ----
export async function payMemberPeriodCombined(input: {
  tanggal: string;
  anggotaId: string;
  anggotaNama: string;
  periodeNama: string;
  bills: TagihanBunga[];
  allWajib: PinjamanWajib[];
  allBebas: PinjamanBebas[];
}) {
  const unpaid = input.bills.filter((b) => b.sisaBunga > 0);
  if (unpaid.length === 0) {
    throw new Error('Tidak ada tagihan bunga yang perlu dibayar untuk anggota ini.');
  }

  // Kelompokkan per pinjaman agar pembayaran tetap memisahkan BUNGA_WAJIB dan BUNGA_BEBAS di Kas Masuk
  const grouped = new Map<string, { loanType: LoanType; loanId: string; bills: TagihanBunga[] }>();
  for (const b of unpaid) {
    const key = `${b.loanType}:${b.loanId}`;
    const cur = grouped.get(key) || { loanType: b.loanType, loanId: b.loanId, bills: [] };
    cur.bills.push(b);
    grouped.set(key, cur);
  }

  const items = [];
  for (const [, g] of grouped) {
    const loan =
      g.loanType === 'WAJIB'
        ? input.allWajib.find((w) => w.id === g.loanId)
        : input.allBebas.find((b) => b.id === g.loanId);
    if (!loan) continue;
    const totalBunga = g.bills.reduce((a, b) => a + b.sisaBunga, 0);
    items.push({
      loan,
      loanType: g.loanType,
      bayarPokok: 0,
      bayarBunga: totalBunga,
      unpaidTagihan: g.bills,
    });
  }

  if (items.length === 0) {
    throw new Error('Data pinjaman terkait tidak ditemukan.');
  }

  return commitPaymentTransaction({
    tanggal: input.tanggal,
    anggotaId: input.anggotaId,
    anggotaNama: input.anggotaNama,
    jenisTransaksi: items.length > 1 ? 'GABUNGAN' : 'BAYAR_BUNGA',
    keterangan: `Pelunasan bunga gabungan (Wajib + Bebas) — ${input.periodeNama}`,
    items,
  });
}

export async function updateTagihanTanggalBayar(input: {
  bills: TagihanBunga[];
  newDate: string;
  syncKasMasuk: boolean;
  allKasMasuk: KasMasuk[];
  allPembayaran: Array<{ id: string; loanType: string; tanggal: string; anggotaId: string }>;
}) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.newDate)) {
    throw new Error('Tanggal pembayaran tidak valid.');
  }
  const targets = input.bills.filter((b) => b.bungaDibayar > 0 || Boolean(b.tanggalBayar));
  if (targets.length === 0) {
    throw new Error('Tidak ada data pembayaran bunga untuk diperbarui.');
  }

  const batch = writeBatch(db);
  const updatedKasIds = new Set<string>();
  const updatedPayIds = new Set<string>();

  for (const bill of targets) {
    const oldDate = bill.tanggalBayar;
    batch.update(doc(db, 'tagihan_bunga', bill.id), {
      tanggalBayar: input.newDate,
      updatedAt: serverTimestamp(),
    });

    if (input.syncKasMasuk && oldDate && oldDate !== input.newDate) {
      const targetKategori: KategoriKasMasuk =
        bill.loanType === 'WAJIB' ? 'BUNGA_WAJIB' : 'BUNGA_BEBAS';

      const matchingKas = input.allKasMasuk.filter(
        (k) =>
          !k.dibatalkan &&
          !updatedKasIds.has(k.id) &&
          k.anggotaId === bill.anggotaId &&
          k.kategori === targetKategori &&
          k.tanggal === oldDate &&
          k.sumber.includes(bill.kodePinjaman),
      );

      for (const km of matchingKas) {
        updatedKasIds.add(km.id);
        batch.update(doc(db, 'kas_masuk', km.id), {
          tanggal: input.newDate,
        });

        if (km.referensiPembayaranId && !updatedPayIds.has(km.referensiPembayaranId)) {
          const payDoc = input.allPembayaran.find((p) => p.id === km.referensiPembayaranId);
          if (payDoc && payDoc.tanggal === oldDate) {
            const shouldUpdateParent =
              payDoc.loanType !== 'GABUNGAN' || targets.length > 1;
            if (shouldUpdateParent) {
              updatedPayIds.add(payDoc.id);
              batch.update(doc(db, 'pembayaran', payDoc.id), {
                tanggal: input.newDate,
              });
            }
          }
        }
      }
    }
  }

  const first = targets[0];
  addRiwayatToBatch(batch, {
    tanggal: input.newDate,
    jenisAktivitas: 'EDIT_TANGGAL_BAYAR',
    entitas: 'Tagihan_Bunga',
    referensiId: first.id,
    anggotaNama: first.anggotaNama,
    nominal: targets.reduce((a, b) => a + b.bungaDibayar, 0),
    keterangan: `Ubah tanggal pembayaran bunga ${targets.map((t) => t.kodePinjaman).join(', ')} (${first.periodeNama}) ke ${input.newDate}${updatedKasIds.size > 0 ? ` (+${updatedKasIds.size} Kas Masuk)` : ''}`,
  });

  try {
    await batch.commit();
    return {
      updatedBills: targets.length,
      updatedKas: updatedKasIds.size,
      updatedPembayaran: updatedPayIds.size,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tagihan_bunga/${first.id}`);
  }
}

