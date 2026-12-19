import {
  Anggota,
  KasKeluar,
  KasMasuk,
  LoanType,
  PeriodePembayaran,
  PinjamanBebas,
  PinjamanWajib,
  TagihanBunga,
} from '../types';

/**
 * Rumus resmi: Bunga Periode = Sisa Pokok Pinjaman × Suku Bunga% (bawaan 15%).
 * Bunga TIDAK pernah dihitung ulang dari tunggakan bunga (tanpa bunga berbunga).
 */
export function calculatePeriodInterest(sisaPokok: number, sukuBungaPersen = 15): number {
  if (sisaPokok <= 0 || sukuBungaPersen <= 0) return 0;
  return Math.round((sisaPokok * sukuBungaPersen) / 100);
}

/** Menambahkan sejumlah bulan kalender ke tanggal ISO (YYYY-MM-DD) secara aman (clamping akhir bulan). */
export function addMonthsISO(dateStr: string, months: number): string {
  if (!dateStr || dateStr.length < 10) return '';
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const targetMonthIndex = m - 1 + months;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTarget = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfTarget);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function getLoanStartDate(loan: PinjamanWajib | PinjamanBebas, loanType: LoanType): string {
  return loanType === 'WAJIB'
    ? (loan as PinjamanWajib).tanggalMulai || ''
    : (loan as PinjamanBebas).tanggalPinjam || '';
}

/**
 * Pinjaman hanya wajib membayar bunga pada suatu periode jika sudah berjalan
 * minimal 6 bulan sejak tanggal pinjaman (tanggalMulai / tanggalPinjam).
 * Contoh: pinjam 2023-01-15 -> baru masuk tagihan mulai periode >= 2023-07-15,
 * tidak akan muncul pada periode tahun 2020.
 */
export function isLoanEligibleForPeriod(
  loan: PinjamanWajib | PinjamanBebas,
  loanType: LoanType,
  tanggalRahina: string,
  minMonths = 6,
): boolean {
  if (!tanggalRahina || tanggalRahina.length < 10) return true;
  const startDate = getLoanStartDate(loan, loanType);
  if (!startDate || startDate.length < 10) return true;
  const periodDay = tanggalRahina.slice(0, 10);
  const loanDay = startDate.slice(0, 10);
  if (minMonths <= 0) {
    return periodDay > loanDay;
  }
  const firstDueDate = addMonthsISO(loanDay, minMonths);
  if (!firstDueDate) return true;
  return periodDay >= firstDueDate;
}


export interface LoanBalanceBreakdown {
  loanId: string;
  loanType: LoanType;
  kodePinjaman: string;
  anggotaId: string;
  anggotaNama: string;
  pokokAwal: number;
  sisaPokok: number;
  sukuBungaPersen: number;
  status: string;
  bungaPeriodeBerjalan: number;
  tunggakanBungaSebelumnya: number;
  totalBungaBelumBayar: number;
  totalPelunasan: number;
  tagihanBelumBayar: TagihanBunga[];
}

export function getLoanBreakdown(
  loan: PinjamanWajib | PinjamanBebas,
  loanType: LoanType,
  allTagihan: TagihanBunga[],
  latestPeriodeId?: string,
): LoanBalanceBreakdown {
  const related = allTagihan
    .filter((t) => t.loanId === loan.id && t.loanType === loanType && t.sisaBunga > 0)
    .sort((a, b) => a.tanggalRahina.localeCompare(b.tanggalRahina));

  let bungaPeriodeBerjalan = 0;
  let tunggakanBungaSebelumnya = 0;

  for (const t of related) {
    if (latestPeriodeId && t.periodeId === latestPeriodeId) {
      bungaPeriodeBerjalan += t.sisaBunga;
    } else if (!latestPeriodeId && related.length > 0 && t.id === related[related.length - 1].id) {
      bungaPeriodeBerjalan += t.sisaBunga;
    } else {
      tunggakanBungaSebelumnya += t.sisaBunga;
    }
  }

  const totalBungaBelumBayar = bungaPeriodeBerjalan + tunggakanBungaSebelumnya;
  const totalPelunasan = loan.sisaPokok + totalBungaBelumBayar;

  return {
    loanId: loan.id,
    loanType,
    kodePinjaman: loan.kodePinjaman,
    anggotaId: loan.anggotaId,
    anggotaNama: loan.anggotaNama,
    pokokAwal: loan.pokokAwal,
    sisaPokok: loan.sisaPokok,
    sukuBungaPersen: loan.sukuBungaPersen,
    status: loan.status,
    bungaPeriodeBerjalan,
    tunggakanBungaSebelumnya,
    totalBungaBelumBayar,
    totalPelunasan,
    tagihanBelumBayar: related,
  };
}

export interface DashboardMetrics {
  saldoAwal: number;
  totalKasMasuk: number;
  totalKasKeluar: number;
  saldoKasSaatIni: number;
  totalPokokWajibAktif: number;
  totalPokokWajibAwal: number;
  totalPokokBebasAktif: number;
  totalPokokBebasAwal: number;
  totalPinjamanBelumLunas: number;
  totalBungaDiterima: number;
  totalBungaWajibDiterima: number;
  totalBungaBebasDiterima: number;
  totalPokokDikembalikan: number;
  totalTunggakanBunga: number;
  jumlahAnggotaAktif: number;
  jumlahAnggotaSudahBayar: number;
  jumlahAnggotaBelumBayar: number;
  jumlahAnggotaCicilan: number;
  activePeriod?: PeriodePembayaran;
}

export function computeDashboardMetrics(params: {
  saldoAwal: number;
  anggota: Anggota[];
  pinjamanWajib: PinjamanWajib[];
  pinjamanBebas: PinjamanBebas[];
  periode: PeriodePembayaran[];
  tagihan: TagihanBunga[];
  kasMasuk: KasMasuk[];
  kasKeluar: KasKeluar[];
}): DashboardMetrics {
  const { saldoAwal, anggota, pinjamanWajib, pinjamanBebas, periode, tagihan, kasMasuk, kasKeluar } = params;

  const activeMasuk = kasMasuk.filter((k) => !k.dibatalkan);
  const activeKeluar = kasKeluar.filter((k) => !k.dibatalkan);

  const totalKasMasuk = activeMasuk.reduce((acc, k) => acc + k.jumlah, 0);
  const totalKasKeluar = activeKeluar.reduce((acc, k) => acc + k.jumlah, 0);
  const saldoKasSaatIni = saldoAwal + totalKasMasuk - totalKasKeluar;

  // Pemisahan ketat: pendapatan bunga vs pengembalian pokok
  const totalBungaWajibDiterima = activeMasuk
    .filter((k) => k.kategori === 'BUNGA_WAJIB')
    .reduce((acc, k) => acc + k.jumlah, 0);
  const totalBungaBebasDiterima = activeMasuk
    .filter((k) => k.kategori === 'BUNGA_BEBAS')
    .reduce((acc, k) => acc + k.jumlah, 0);
  const totalBungaDiterima = totalBungaWajibDiterima + totalBungaBebasDiterima;
  const totalPokokDikembalikan = activeMasuk
    .filter((k) => k.kategori === 'POKOK_WAJIB' || k.kategori === 'POKOK_BEBAS')
    .reduce((acc, k) => acc + k.jumlah, 0);

  const totalPokokWajibAktif = pinjamanWajib
    .filter((p) => p.status !== 'LUNAS')
    .reduce((acc, p) => acc + p.sisaPokok, 0);
  const totalPokokWajibAwal = pinjamanWajib.reduce((acc, p) => acc + p.pokokAwal, 0);

  const totalPokokBebasAktif = pinjamanBebas
    .filter((p) => p.status !== 'LUNAS')
    .reduce((acc, p) => acc + p.sisaPokok, 0);
  const totalPokokBebasAwal = pinjamanBebas.reduce((acc, p) => acc + p.pokokAwal, 0);

  const totalPinjamanBelumLunas = totalPokokWajibAktif + totalPokokBebasAktif;
  const totalTunggakanBunga = tagihan.reduce((acc, t) => acc + t.sisaBunga, 0);

  // Periode terbaru
  const sortedPeriods = [...periode].sort((a, b) => b.tanggalRahina.localeCompare(a.tanggalRahina));
  const activePeriod = sortedPeriods.find((p) => p.status === 'AKTIF') || sortedPeriods[0];

  // Hitung status pembayaran per anggota pada periode aktif (atau seluruh tagihan)
  const scopedBills = activePeriod ? tagihan.filter((t) => t.periodeId === activePeriod.id) : tagihan;
  const byMember = new Map<string, { total: number; sisa: number }>();
  for (const bill of scopedBills) {
    const prev = byMember.get(bill.anggotaId) || { total: 0, sisa: 0 };
    byMember.set(bill.anggotaId, {
      total: prev.total + bill.nominalBunga,
      sisa: prev.sisa + bill.sisaBunga,
    });
  }

  let jumlahAnggotaSudahBayar = 0;
  let jumlahAnggotaBelumBayar = 0;
  let jumlahAnggotaCicilan = 0;
  for (const [, stat] of byMember) {
    if (stat.sisa === 0 && stat.total > 0) jumlahAnggotaSudahBayar++;
    else if (stat.sisa < stat.total) jumlahAnggotaCicilan++;
    else jumlahAnggotaBelumBayar++;
  }

  return {
    saldoAwal,
    totalKasMasuk,
    totalKasKeluar,
    saldoKasSaatIni,
    totalPokokWajibAktif,
    totalPokokWajibAwal,
    totalPokokBebasAktif,
    totalPokokBebasAwal,
    totalPinjamanBelumLunas,
    totalBungaDiterima,
    totalBungaWajibDiterima,
    totalBungaBebasDiterima,
    totalPokokDikembalikan,
    totalTunggakanBunga,
    jumlahAnggotaAktif: anggota.filter((a) => a.statusAktif).length,
    jumlahAnggotaSudahBayar,
    jumlahAnggotaBelumBayar,
    jumlahAnggotaCicilan,
    activePeriod,
  };
}

export function buildMonthlyCashflowSeries(kasMasuk: KasMasuk[], kasKeluar: KasKeluar[]) {
  const map = new Map<string, { bulan: string; masuk: number; keluar: number; bunga: number }>();

  for (const m of kasMasuk) {
    if (m.dibatalkan) continue;
    const ym = m.tanggal.slice(0, 7);
    const cur = map.get(ym) || { bulan: ym, masuk: 0, keluar: 0, bunga: 0 };
    cur.masuk += m.jumlah;
    if (m.kategori === 'BUNGA_WAJIB' || m.kategori === 'BUNGA_BEBAS') cur.bunga += m.jumlah;
    map.set(ym, cur);
  }

  for (const k of kasKeluar) {
    if (k.dibatalkan) continue;
    const ym = k.tanggal.slice(0, 7);
    const cur = map.get(ym) || { bulan: ym, masuk: 0, keluar: 0, bunga: 0 };
    cur.keluar += k.jumlah;
    map.set(ym, cur);
  }

  return Array.from(map.values()).sort((a, b) => a.bulan.localeCompare(b.bulan)).slice(-8);
}

export interface DateRangeFilter {
  mode: 'HARIAN' | 'BULANAN' | 'ENAM_BULANAN' | 'TAHUNAN' | 'RENTANG';
  tanggal: string;
  bulan: string; // YYYY-MM
  tahun: string; // YYYY
  semester: '1' | '2';
  dari: string;
  sampai: string;
}

export function matchesDateFilter(dateStr: string, f: DateRangeFilter): { start: string; end: string; inRange: boolean; beforeStart: boolean } {
  let start = '0000-01-01';
  let end = '9999-12-31';

  if (f.mode === 'HARIAN') {
    start = f.tanggal;
    end = f.tanggal;
  } else if (f.mode === 'BULANAN') {
    const [y, m] = f.bulan.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    start = `${f.bulan}-01`;
    end = `${f.bulan}-${String(lastDay).padStart(2, '0')}`;
  } else if (f.mode === 'ENAM_BULANAN') {
    if (f.semester === '1') {
      start = `${f.tahun}-01-01`;
      end = `${f.tahun}-06-30`;
    } else {
      start = `${f.tahun}-07-01`;
      end = `${f.tahun}-12-31`;
    }
  } else if (f.mode === 'TAHUNAN') {
    start = `${f.tahun}-01-01`;
    end = `${f.tahun}-12-31`;
  } else if (f.mode === 'RENTANG') {
    start = f.dari || '0000-01-01';
    end = f.sampai || '9999-12-31';
  }

  return {
    start,
    end,
    inRange: dateStr >= start && dateStr <= end,
    beforeStart: dateStr < start,
  };
}

export function getPeriodLabel(f: DateRangeFilter): string {
  if (f.mode === 'HARIAN') return `Harian — ${f.tanggal}`;
  if (f.mode === 'BULANAN') return `Bulanan — ${f.bulan}`;
  if (f.mode === 'ENAM_BULANAN')
    return `Enam Bulanan — Semester ${f.semester} Tahun ${f.tahun}`;
  if (f.mode === 'TAHUNAN') return `Tahunan — ${f.tahun}`;
  return `Periode ${f.dari || 'Awal'} s.d. ${f.sampai || 'Sekarang'}`;
}
