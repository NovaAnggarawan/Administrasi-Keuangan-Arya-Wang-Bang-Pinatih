import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, FileDown, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import {
  AppDataState,
  LoanType,
  PeriodePembayaran,
  PinjamanBebas,
  PinjamanWajib,
  TagihanBunga,
} from '../../types';
import {
  createPeriodeAndGenerateBills,
  deleteMultipleTagihanBunga,
  deletePeriodeAndBills,
  deleteTagihanBunga,
  generateMissingBillsForPeriod,
  payMemberPeriodCombined,
  togglePeriodeStatus,
  updateTagihanTanggalBayar,
} from '../../services/firestoreService';
import { ConfirmDialog } from '../ConfirmDialog';
import { PaymentMode } from '../PaymentModal';
import { exportPeriodeBungaPDF } from '../../utils/export';
import { isLoanEligibleForPeriod } from '../../utils/finance';
import { compareMemberCode, formatRupiah, formatTanggal, getTodayISO } from '../../utils/format';

interface PeriodeViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onOpenPayment: (
    loan: PinjamanWajib | PinjamanBebas,
    loanType: LoanType,
    mode: PaymentMode,
  ) => void;
}

interface CombinedMemberRow {
  anggotaId: string;
  nomorAnggota: string;
  anggotaNama: string;
  bills: TagihanBunga[];
  kodeList: string[];
  dasarPokokWajib: number;
  dasarPokokBebas: number;
  bungaWajib: number;
  bungaBebas: number;
  totalBunga: number;
  totalDibayar: number;
  totalSisa: number;
  latestPayDate: string;
  status: 'SUDAH_BAYAR' | 'CICILAN' | 'BELUM_BAYAR';
}

export function PeriodeView({ data, isAdmin, onNotify, onOpenPayment }: PeriodeViewProps) {
  const sortedPeriods = useMemo(
    () => [...data.periode].sort((a, b) => b.tanggalRahina.localeCompare(a.tanggalRahina)),
    [data.periode],
  );

  const [selectedId, setSelectedId] = useState<string>(sortedPeriods[0]?.id || '');
  const selectedPeriod: PeriodePembayaran | undefined =
    sortedPeriods.find((p) => p.id === selectedId) || sortedPeriods[0];

  const [typeFilter, setTypeFilter] = useState<'ALL' | 'WAJIB' | 'BEBAS'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [confirmPayCombined, setConfirmPayCombined] = useState<CombinedMemberRow | null>(null);
  const [payDate, setPayDate] = useState(getTodayISO());
  const [editDateTarget, setEditDateTarget] = useState<{
    label: string;
    oldDate: string;
    bills: TagihanBunga[];
  } | null>(null);
  const [editNewDate, setEditNewDate] = useState('');
  const [editSyncKas, setEditSyncKas] = useState(true);
  const [confirmDeletePeriode, setConfirmDeletePeriode] = useState<PeriodePembayaran | null>(null);
  const [confirmDeleteBill, setConfirmDeleteBill] = useState<TagihanBunga | null>(null);

  const [namaPeriode, setNamaPeriode] = useState('');
  const [tanggalRahina, setTanggalRahina] = useState(data.pengaturan.nextRahinaDate || '');
  const [tahun, setTahun] = useState(String(new Date().getFullYear()));
  const [periodeKe, setPeriodeKe] = useState('1');
  const [catatan, setCatatan] = useState('');
  const [minMonths, setMinMonths] = useState<number>(6);

  const memberCodeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of data.anggota) {
      map.set(a.id, a.nomorAnggota || '');
    }
    return map;
  }, [data.anggota]);

  const wajibMap = useMemo(
    () => new Map(data.pinjamanWajib.map((p) => [p.id, p])),
    [data.pinjamanWajib],
  );
  const bebasMap = useMemo(
    () => new Map(data.pinjamanBebas.map((p) => [p.id, p])),
    [data.pinjamanBebas],
  );

  // Pisahkan tagihan yang valid vs tagihan lama yang belum memenuhi masa 6 bulan (dan belum dibayar)
  const { allBillsInPeriod, ineligibleUnpaidBills } = useMemo(() => {
    if (!selectedPeriod) {
      return { allBillsInPeriod: [] as TagihanBunga[], ineligibleUnpaidBills: [] as TagihanBunga[] };
    }
    const raw = data.tagihan.filter((t) => t.periodeId === selectedPeriod.id);
    const valid: TagihanBunga[] = [];
    const invalid: TagihanBunga[] = [];

    for (const t of raw) {
      const loan =
        t.loanType === 'WAJIB' ? wajibMap.get(t.loanId) : bebasMap.get(t.loanId);
      // Selalu blokir pinjaman yang tanggalnya pada/setelah tanggal periode (mis. pinjam 2023 di periode 2020)
      const isAfterPeriod = loan
        ? !isLoanEligibleForPeriod(loan, t.loanType, selectedPeriod.tanggalRahina, 0)
        : false;
      // Jangan sembunyikan tagihan yang sudah memiliki pembayaran agar tetap sinkron dengan Kas Masuk
      if (isAfterPeriod && t.bungaDibayar === 0) {
        invalid.push(t);
      } else {
        valid.push(t);
      }
    }

    valid.sort((a, b) => {
      const cmp = compareMemberCode(
        memberCodeMap.get(a.anggotaId),
        memberCodeMap.get(b.anggotaId),
        a.anggotaNama,
        b.anggotaNama,
      );
      if (cmp !== 0) return cmp;
      return a.kodePinjaman.localeCompare(b.kodePinjaman, 'id', { numeric: true });
    });

    return { allBillsInPeriod: valid, ineligibleUnpaidBills: invalid };
  }, [data.tagihan, selectedPeriod, wajibMap, bebasMap, memberCodeMap]);

  // Mode "Semua Jenis" -> GABUNGKAN Pinjaman Wajib + Pinjaman Bebas per anggota, urut sesuai kode Data Anggota!
  const combinedRows = useMemo<CombinedMemberRow[]>(() => {
    const map = new Map<string, CombinedMemberRow>();
    for (const t of allBillsInPeriod) {
      const existing = map.get(t.anggotaId) || {
        anggotaId: t.anggotaId,
        nomorAnggota: memberCodeMap.get(t.anggotaId) || '',
        anggotaNama: t.anggotaNama,
        bills: [],
        kodeList: [],
        dasarPokokWajib: 0,
        dasarPokokBebas: 0,
        bungaWajib: 0,
        bungaBebas: 0,
        totalBunga: 0,
        totalDibayar: 0,
        totalSisa: 0,
        latestPayDate: '',
        status: 'BELUM_BAYAR' as const,
      };
      existing.bills.push(t);
      if (!existing.kodeList.includes(t.kodePinjaman)) existing.kodeList.push(t.kodePinjaman);
      if (t.loanType === 'WAJIB') {
        existing.dasarPokokWajib += t.dasarPokok;
        existing.bungaWajib += t.nominalBunga;
      } else {
        existing.dasarPokokBebas += t.dasarPokok;
        existing.bungaBebas += t.nominalBunga;
      }
      existing.totalBunga += t.nominalBunga;
      existing.totalDibayar += t.bungaDibayar;
      existing.totalSisa += t.sisaBunga;
      if (t.tanggalBayar && t.tanggalBayar > existing.latestPayDate) {
        existing.latestPayDate = t.tanggalBayar;
      }
      map.set(t.anggotaId, existing);
    }

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        status:
          row.totalSisa === 0 && row.totalBunga > 0
            ? ('SUDAH_BAYAR' as const)
            : row.totalDibayar > 0
              ? ('CICILAN' as const)
              : ('BELUM_BAYAR' as const),
      }))
      .sort((a, b) =>
        compareMemberCode(a.nomorAnggota, b.nomorAnggota, a.anggotaNama, b.anggotaNama),
      );
  }, [allBillsInPeriod, memberCodeMap]);

  const combinedTotals = useMemo(() => {
    return combinedRows.reduce(
      (acc, r) => ({
        pinjamanWajib: acc.pinjamanWajib + r.dasarPokokWajib,
        pinjamanBebas: acc.pinjamanBebas + r.dasarPokokBebas,
        bungaWajib: acc.bungaWajib + r.bungaWajib,
        bungaBebas: acc.bungaBebas + r.bungaBebas,
      }),
      { pinjamanWajib: 0, pinjamanBebas: 0, bungaWajib: 0, bungaBebas: 0 },
    );
  }, [combinedRows]);

  const singleTypeBills = useMemo(() => {
    if (typeFilter === 'ALL') return [];
    return allBillsInPeriod.filter((t) => t.loanType === typeFilter);
  }, [allBillsInPeriod, typeFilter]);

  const singleTypeTotals = useMemo(() => {
    const totalDasarPokok = singleTypeBills.reduce((a, b) => a + b.dasarPokok, 0);
    const totalBunga = singleTypeBills.reduce((a, b) => a + b.nominalBunga, 0);
    const totalDibayar = singleTypeBills.reduce((a, b) => a + b.bungaDibayar, 0);
    const totalSisa = singleTypeBills.reduce((a, b) => a + b.sisaBunga, 0);
    const memberCount = new Set(singleTypeBills.map((t) => t.anggotaId)).size;
    return {
      memberCount,
      billCount: singleTypeBills.length,
      totalDasarPokok,
      totalBunga,
      totalDibayar,
      totalSisa,
    };
  }, [singleTypeBills]);

  const stats = useMemo(() => {
    if (typeFilter !== 'ALL') {
      return {
        memberCount: singleTypeTotals.memberCount,
        billCount: singleTypeTotals.billCount,
        totalTagihan: singleTypeTotals.totalBunga,
        totalDiterima: singleTypeTotals.totalDibayar,
        totalTunggakan: singleTypeTotals.totalSisa,
      };
    }
    const totalTagihan = allBillsInPeriod.reduce((a, b) => a + b.nominalBunga, 0);
    const totalDiterima = allBillsInPeriod.reduce((a, b) => a + b.bungaDibayar, 0);
    const totalTunggakan = allBillsInPeriod.reduce((a, b) => a + b.sisaBunga, 0);
    return {
      memberCount: combinedRows.length,
      billCount: allBillsInPeriod.length,
      totalTagihan,
      totalDiterima,
      totalTunggakan,
    };
  }, [typeFilter, singleTypeTotals, allBillsInPeriod, combinedRows.length]);

  const activeWajib = useMemo(
    () => data.pinjamanWajib.filter((p) => p.status !== 'LUNAS' && p.sisaPokok > 0),
    [data.pinjamanWajib],
  );
  const activeBebas = useMemo(
    () => data.pinjamanBebas.filter((p) => p.status !== 'LUNAS' && p.sisaPokok > 0),
    [data.pinjamanBebas],
  );

  const eligibleWajibForModal = useMemo(
    () => activeWajib.filter((p) => isLoanEligibleForPeriod(p, 'WAJIB', tanggalRahina, minMonths)),
    [activeWajib, tanggalRahina, minMonths],
  );
  const eligibleBebasForModal = useMemo(
    () => activeBebas.filter((p) => isLoanEligibleForPeriod(p, 'BEBAS', tanggalRahina, minMonths)),
    [activeBebas, tanggalRahina, minMonths],
  );
  const skippedLoansForModal =
    activeWajib.length - eligibleWajibForModal.length + (activeBebas.length - eligibleBebasForModal.length);

  // Pinjaman aktif yang dipinjam SEBELUM tanggal periode namun belum masuk tagihan (karena < 6 bulan atau belum disinkronkan)
  const unbilledLoansBeforePeriod = useMemo(() => {
    if (!selectedPeriod) return [] as Array<{ loanType: LoanType; nama: string; kode: string }>;
    const existingKeys = new Set(
      data.tagihan
        .filter((t) => t.periodeId === selectedPeriod.id)
        .map((t) => `${t.loanType}:${t.loanId}`),
    );
    const list: Array<{ loanType: LoanType; nama: string; kode: string }> = [];
    for (const w of activeWajib) {
      if (existingKeys.has(`WAJIB:${w.id}`)) continue;
      if (isLoanEligibleForPeriod(w, 'WAJIB', selectedPeriod.tanggalRahina, 0)) {
        list.push({ loanType: 'WAJIB', nama: w.anggotaNama, kode: w.kodePinjaman });
      }
    }
    for (const b of activeBebas) {
      if (existingKeys.has(`BEBAS:${b.id}`)) continue;
      if (isLoanEligibleForPeriod(b, 'BEBAS', selectedPeriod.tanggalRahina, 0)) {
        list.push({ loanType: 'BEBAS', nama: b.anggotaNama, kode: b.kodePinjaman });
      }
    }
    return list;
  }, [selectedPeriod, data.tagihan, activeWajib, activeBebas]);

  const handleIncludeAllBeforePeriod = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    try {
      const added = await generateMissingBillsForPeriod({
        periode: selectedPeriod,
        activeWajib,
        activeBebas,
        existingTagihan: data.tagihan,
        minMonths: 0,
      });
      if (added === 0) {
        onNotify('Tidak ada pinjaman tambahan sebelum tanggal periode ini.');
      } else {
        onNotify(`${added} tagihan pinjaman aktif sebelum tanggal periode berhasil ditambahkan.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambahkan tagihan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCleanupIneligibleBills = async () => {
    if (ineligibleUnpaidBills.length === 0) return;
    setBusy(true);
    try {
      const removed = await deleteMultipleTagihanBunga(ineligibleUnpaidBills);
      onNotify(`${removed} tagihan yang belum mencapai 6 bulan pada periode ini berhasil dibersihkan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membersihkan tagihan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tanggalRahina) {
      onNotify(
        'Tanggal Rahina Anggarkasih Julungwangi wajib ditentukan sesuai kalender Bali.',
        'error',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await createPeriodeAndGenerateBills({
        namaPeriode: namaPeriode || `Rahina Anggarkasih Julungwangi ${tahun} (#${periodeKe})`,
        tanggalRahina,
        tahun: Number(tahun) || new Date().getFullYear(),
        periodeKe: Number(periodeKe) || 1,
        catatan,
        activeWajib,
        activeBebas,
        existingTagihan: data.tagihan,
        minMonths,
      });
      setSelectedId(res.periodeId);
      setModalOpen(false);
      onNotify(
        `Periode baru dibuat dengan ${res.countGenerated} tagihan bunga 15% aktif (${formatRupiah(res.totalNominal)}).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat periode baru.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncMissing = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    try {
      const added = await generateMissingBillsForPeriod({
        periode: selectedPeriod,
        activeWajib,
        activeBebas,
        existingTagihan: data.tagihan,
      });
      if (added === 0) {
        onNotify('Seluruh pinjaman aktif sudah memiliki tagihan pada periode ini.');
      } else {
        onNotify(`${added} tagihan pinjaman aktif baru berhasil ditambahkan.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyinkronkan tagihan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    try {
      await togglePeriodeStatus(selectedPeriod);
      onNotify('Status periode berhasil diperbarui.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCombinedPay = async () => {
    if (!confirmPayCombined || !selectedPeriod) return;
    setBusy(true);
    try {
      const res = await payMemberPeriodCombined({
        tanggal: payDate || getTodayISO(),
        anggotaId: confirmPayCombined.anggotaId,
        anggotaNama: confirmPayCombined.anggotaNama,
        periodeNama: selectedPeriod.namaPeriode,
        bills: confirmPayCombined.bills,
        allWajib: data.pinjamanWajib,
        allBebas: data.pinjamanBebas,
      });
      onNotify(
        `Lunas! Pembayaran gabungan ${confirmPayCombined.anggotaNama} (${formatRupiah(res.totalBayar)}) berhasil dicatat terpisah ke Kas Masuk.`,
      );
      setConfirmPayCombined(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mencatat pelunasan gabungan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePeriode = async () => {
    if (!confirmDeletePeriode) return;
    setBusy(true);
    try {
      await deletePeriodeAndBills(confirmDeletePeriode);
      onNotify(`Periode "${confirmDeletePeriode.namaPeriode}" beserta tagihannya berhasil dihapus.`);
      setConfirmDeletePeriode(null);
      setSelectedId('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus periode.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBill = async () => {
    if (!confirmDeleteBill) return;
    setBusy(true);
    try {
      await deleteTagihanBunga(confirmDeleteBill);
      onNotify(`Tagihan ${confirmDeleteBill.kodePinjaman} milik ${confirmDeleteBill.anggotaNama} berhasil dihapus.`);
      setConfirmDeleteBill(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus tagihan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    try {
      await exportPeriodeBungaPDF({
        namaOrganisasi: data.pengaturan.namaOrganisasi,
        subjudul: data.pengaturan.subjudul,
        namaPeriode: selectedPeriod.namaPeriode,
        tanggalRahina: selectedPeriod.tanggalRahina,
        rows: combinedRows.map((row) => ({
          anggotaNama: row.anggotaNama,
          pinjamanWajib: row.dasarPokokWajib,
          pinjamanBebas: row.dasarPokokBebas,
          bungaWajib: row.bungaWajib,
          bungaBebas: row.bungaBebas,
          totalPembayaran: row.totalBunga,
        })),
        namaKetua: data.pengaturan.namaKetua,
        namaBendahara: data.pengaturan.namaBendahara,
        namaMengetahui: data.pengaturan.namaMengetahui,
      });
      onNotify('Daftar Pembayaran Bunga PDF berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat file PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDateTarget) return;
    if (!editNewDate) {
      onNotify('Pilih tanggal pembayaran yang baru.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await updateTagihanTanggalBayar({
        bills: editDateTarget.bills,
        newDate: editNewDate,
        syncKasMasuk: editSyncKas,
        allKasMasuk: data.kasMasuk,
        allPembayaran: data.pembayaran,
      });
      onNotify(
        res.updatedKas > 0
          ? `Tanggal pembayaran diperbarui (${res.updatedKas} entri Kas Masuk ikut disinkronkan).`
          : 'Tanggal pembayaran bunga berhasil diperbarui.',
      );
      setEditDateTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui tanggal pembayaran.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="max-w-3xl">
          <h3 className="text-sm font-semibold text-[#0E3B2E]">
            Pembayaran Bunga — Rahina Anggarkasih Julungwangi
          </h3>
          <p className="mt-1 text-[11px] sm:text-xs text-[#56665F] leading-relaxed">
            Bunga tetap <strong>15% setiap 6 bulan</strong> dari sisa pokok (Wajib &amp; Bebas).
            Mode <strong>Gabungan</strong> menyatukan tagihan per anggota agar cukup sekali klik{' '}
            <strong>Lunas</strong>, sementara Kas Masuk tetap terpisah.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              const y = new Date().getFullYear();
              const nextKe = data.periode.filter((p) => p.tahun === y).length + 1;
              setTahun(String(y));
              setPeriodeKe(String(nextKe));
              setNamaPeriode(`Rahina Anggarkasih Julungwangi ${y} (Periode ${nextKe})`);
              setTanggalRahina(data.pengaturan.nextRahinaDate || '');
              setCatatan('');
              setModalOpen(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Buat Periode Baru
          </button>
        )}
      </div>

      {sortedPeriods.length === 0 ? (
        <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-8 sm:p-10 text-center">
          <Calendar className="w-10 h-10 text-[#9CA9A2] mx-auto mb-3" />
          <p className="text-sm font-medium text-[#17231E]">Belum Ada Periode Pembayaran</p>
          <p className="mt-1 text-xs text-[#56665F]">
            Buat periode pertama dengan memasukkan tanggal Rahina Anggarkasih Julungwangi dari
            kalender Bali resmi.
          </p>
        </div>
      ) : (
        <>
          {/* Period selector bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
            {/* Mobile dropdown selector so long period names never wrap awkwardly */}
            <div className="md:hidden">
              <label className="block text-[11px] font-medium text-[#56665F] mb-1">
                Pilih Periode Pembayaran
              </label>
              <select
                value={selectedPeriod?.id || ''}
                onChange={(e) => setSelectedId(e.target.value)}
                aria-label="Pilih periode pembayaran bunga"
                className="w-full px-3.5 py-2.5 bg-white border border-[#CFD8D0] rounded-xl text-sm font-medium text-[#0E3B2E]"
              >
                {sortedPeriods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.namaPeriode} — {formatTanggal(p.tanggalRahina)}
                  </option>
                ))}
              </select>
            </div>

            {/* Desktop buttons */}
            <div className="hidden md:flex flex-wrap items-center gap-2">
              {sortedPeriods.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    selectedPeriod?.id === p.id
                      ? 'bg-[#0E3B2E] text-white border-[#0E3B2E]'
                      : 'bg-white text-[#17231E] border-[#D4DCD4] hover:bg-[#EEF2ED]'
                  }`}
                >
                  {p.namaPeriode}
                  <span className="ml-2 opacity-75">{formatTanggal(p.tanggalRahina)}</span>
                </button>
              ))}
            </div>

            {selectedPeriod && (
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium bg-[#0E3B2E] text-white rounded-xl sm:rounded-lg hover:bg-[#14503F] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span>Download PDF</span>
                </button>
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={handleSyncMissing}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium bg-white border border-[#CFD8D0] rounded-xl sm:rounded-lg hover:bg-[#F2F5F1] cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      <span className="sm:hidden">Sinkron</span>
                      <span className="hidden sm:inline">Sinkron Pinjaman Aktif</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleStatus}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium bg-white border border-[#CFD8D0] rounded-xl sm:rounded-lg hover:bg-[#F2F5F1] cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{selectedPeriod.status === 'AKTIF' ? 'Selesai' : 'Aktifkan'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePeriode(selectedPeriod)}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-xl sm:rounded-lg hover:bg-[#FEE2E2] cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="sm:hidden">Hapus</span>
                      <span className="hidden sm:inline">Hapus Periode</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {isAdmin && ineligibleUnpaidBills.length > 0 && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#92400E]">
              <span>
                Ditemukan <strong>{ineligibleUnpaidBills.length} tagihan belum dibayar</strong> yang
                tanggal pinjamannya pada atau setelah tanggal periode{' '}
                <strong>{formatTanggal(selectedPeriod?.tanggalRahina)}</strong>. Tagihan tersebut
                sudah disembunyikan dari tabel dan PDF.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleCleanupIneligibleBills}
                className="px-3 py-1.5 rounded-lg bg-[#92400E] text-white font-medium hover:bg-[#78350F] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                Bersihkan Tagihan
              </button>
            </div>
          )}

          {isAdmin && selectedPeriod && unbilledLoansBeforePeriod.length > 0 && (
            <div className="bg-[#EEF5F1] border border-[#C7DCD0] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#0E3B2E]">
              <span>
                Ada <strong>{unbilledLoansBeforePeriod.length} pinjaman aktif</strong> yang
                dipinjam sebelum <strong>{formatTanggal(selectedPeriod.tanggalRahina)}</strong>{' '}
                namun belum masuk tagihan periode ini (
                {unbilledLoansBeforePeriod
                  .slice(0, 3)
                  .map((l) => l.nama)
                  .join(', ')}
                {unbilledLoansBeforePeriod.length > 3 ? ', dll.' : ''}). Pinjaman baru &lt; 6 bulan
                dilewati otomatis, tetapi Anda dapat memasukkannya jika sudah waktunya ditagih.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleIncludeAllBeforePeriod}
                className="px-3 py-1.5 rounded-lg bg-[#0E3B2E] text-white font-medium hover:bg-[#14503F] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                Masukkan Juga ({unbilledLoansBeforePeriod.length})
              </button>
            </div>
          )}

          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
              <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug">
                {typeFilter === 'WAJIB'
                  ? 'Total Bunga Wajib'
                  : typeFilter === 'BEBAS'
                    ? 'Total Bunga Bebas'
                    : 'Total Tagihan'}
              </p>
              <p className="mt-1 font-mono text-[15px] sm:text-lg font-semibold text-[#17231E] tabular-nums truncate">
                {formatRupiah(stats.totalTagihan)}
              </p>
              <p className="text-[10px] sm:text-xs text-[#73837C] mt-0.5 truncate">
                {stats.memberCount} anggota · {stats.billCount} pinj.
              </p>
            </div>
            <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
              <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug">
                {typeFilter === 'WAJIB'
                  ? 'Diterima (Wajib)'
                  : typeFilter === 'BEBAS'
                    ? 'Diterima (Bebas)'
                    : 'Total Diterima'}
              </p>
              <p className="mt-1 font-mono text-[15px] sm:text-lg font-semibold text-[#15803D] tabular-nums truncate">
                {formatRupiah(stats.totalDiterima)}
              </p>
              <p className="text-[10px] sm:text-xs text-[#73837C] mt-0.5 truncate">
                Pemasukan bunga
              </p>
            </div>
            <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
              <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug">
                {typeFilter === 'WAJIB'
                  ? 'Tunggakan (Wajib)'
                  : typeFilter === 'BEBAS'
                    ? 'Tunggakan (Bebas)'
                    : 'Total Tunggakan'}
              </p>
              <p className="mt-1 font-mono text-[15px] sm:text-lg font-semibold text-[#B91C1C] tabular-nums truncate">
                {formatRupiah(stats.totalTunggakan)}
              </p>
              <p className="text-[10px] sm:text-xs text-[#73837C] mt-0.5 truncate">
                Tanpa bunga berbunga
              </p>
            </div>
            <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
              <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug">Rahina</p>
              <p className="mt-1 text-sm sm:text-base font-semibold text-[#0E3B2E] tabular-nums truncate">
                {selectedPeriod ? formatTanggal(selectedPeriod.tanggalRahina) : '—'}
              </p>
              <p className="text-[10px] sm:text-xs text-[#73837C] mt-0.5 truncate">
                Status: {selectedPeriod?.status}
              </p>
            </div>
          </div>

          {/* Filter by loan type */}
          <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#E9EDE7] rounded-xl sm:rounded-lg w-full sm:w-fit">
            {(['ALL', 'WAJIB', 'BEBAS'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded-lg sm:rounded-md cursor-pointer whitespace-nowrap text-center ${
                  typeFilter === t
                    ? 'bg-white text-[#0E3B2E] shadow-xs'
                    : 'text-[#56665F] hover:text-[#17231E]'
                }`}
              >
                <span className="sm:hidden">
                  {t === 'ALL' ? 'Gabungan' : t === 'WAJIB' ? 'Wajib' : 'Bebas'}
                </span>
                <span className="hidden sm:inline">
                  {t === 'ALL'
                    ? 'Semua Jenis (Gabungan Total)'
                    : t === 'WAJIB'
                      ? 'Pinjaman Wajib'
                      : 'Pinjaman Bebas'}
                </span>
              </button>
            ))}
          </div>

          {/* TABLE: GABUNGAN PER ANGGOTA (when ALL selected) */}
          {typeFilter === 'ALL' ? (
            <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-[#EEF1ED]">
                {combinedRows.length === 0 ? (
                  <p className="px-4 py-10 text-center text-xs text-[#56665F]">
                    Belum ada tagihan pada periode ini.
                  </p>
                ) : (
                  combinedRows.map((row, idx) => {
                    const statusLabel =
                      row.status === 'SUDAH_BAYAR'
                        ? 'Lunas'
                        : row.status === 'CICILAN'
                          ? 'Cicilan'
                          : 'Belum Bayar';
                    const statusClass =
                      row.status === 'SUDAH_BAYAR'
                        ? 'text-[#15803D]'
                        : row.status === 'CICILAN'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]';

                    return (
                      <div key={row.anggotaId} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-[#17231E] leading-snug">
                              <span className="text-[#73837C] font-mono mr-1.5">{idx + 1}.</span>
                              {row.anggotaNama}
                            </p>
                            <p className="font-mono text-[10px] text-[#73837C] mt-0.5 truncate">
                              {row.nomorAnggota ? `${row.nomorAnggota} · ` : ''}
                              {row.kodeList.join(' + ')}
                            </p>
                          </div>
                          <span className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${statusClass}`}>
                            {statusLabel}
                          </span>
                        </div>

                        <div className="rounded-xl bg-[#F6F8F5] px-3 py-2 text-[11px] space-y-1.5">
                          <div className="grid grid-cols-2 gap-2 pb-1.5 border-b border-[#E5EAE4]">
                            <div className="min-w-0">
                              <p className="text-[#6B7A73] text-[10px]">Pinjaman Wajib</p>
                              <p className="font-mono font-semibold text-[#17231E] tabular-nums truncate">
                                {row.dasarPokokWajib > 0 ? formatRupiah(row.dasarPokokWajib) : '—'}
                              </p>
                            </div>
                            <div className="min-w-0 text-right">
                              <p className="text-[#6B7A73] text-[10px]">Pinjaman Bebas</p>
                              <p className="font-mono font-semibold text-[#17231E] tabular-nums truncate">
                                {row.dasarPokokBebas > 0 ? formatRupiah(row.dasarPokokBebas) : '—'}
                              </p>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div className="min-w-0">
                              <p className="text-[#6B7A73] text-[10px]">Bunga Wajib</p>
                              <p className="font-mono font-medium text-[#17231E] tabular-nums truncate">
                                {row.bungaWajib > 0 ? formatRupiah(row.bungaWajib) : '—'}
                              </p>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[#6B7A73] text-[10px]">Bunga Bebas</p>
                              <p className="font-mono font-medium text-[#17231E] tabular-nums truncate">
                                {row.bungaBebas > 0 ? formatRupiah(row.bungaBebas) : '—'}
                              </p>
                            </div>
                            <div className="min-w-0 text-right">
                              <p className="text-[#6B7A73] text-[10px]">Total Bunga</p>
                              <p className="font-mono font-bold text-[#0E3B2E] tabular-nums truncate">
                                {formatRupiah(row.totalBunga)}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="text-[#56665F] tabular-nums min-w-0 truncate">
                            {row.totalDibayar > 0 ? (
                              <>
                                Dibayar <strong className="text-[#15803D] font-mono">{formatRupiah(row.totalDibayar)}</strong>
                                {row.latestPayDate ? ` · ${formatTanggal(row.latestPayDate)}` : ''}
                              </>
                            ) : (
                              <span>Sisa: <strong className="text-[#B91C1C] font-mono">{formatRupiah(row.totalSisa)}</strong></span>
                            )}
                          </div>

                          {isAdmin && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {row.totalSisa > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayDate(getTodayISO());
                                    setConfirmPayCombined(row);
                                  }}
                                  className="px-3 py-1.5 text-[11px] font-semibold bg-[#0E3B2E] text-white rounded-lg active:opacity-90 cursor-pointer whitespace-nowrap"
                                >
                                  Lunas
                                </button>
                              ) : (
                                <span className="text-[11px] font-semibold text-[#15803D] pr-0.5">
                                  Selesai
                                </span>
                              )}
                              {row.totalDibayar > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const paidBills = row.bills.filter(
                                      (b) => b.bungaDibayar > 0 || Boolean(b.tanggalBayar),
                                    );
                                    setEditNewDate(row.latestPayDate || getTodayISO());
                                    setEditSyncKas(true);
                                    setEditDateTarget({
                                      label: `${row.anggotaNama} (${row.kodeList.join(' + ')})`,
                                      oldDate: row.latestPayDate,
                                      bills: paidBills,
                                    });
                                  }}
                                  className="w-8 h-8 flex items-center justify-center text-[#56665F] border border-[#E0E5DF] rounded-lg active:bg-[#EEF5F1] cursor-pointer"
                                  title="Edit tanggal pembayaran"
                                  aria-label="Edit tanggal pembayaran"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                {combinedRows.length > 0 && (
                  <div className="bg-[#EEF5F1] px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold text-[#0E3B2E]">
                    <span>TOTAL PERIODE</span>
                    <div className="text-right font-mono tabular-nums">
                      <div>{formatRupiah(stats.totalTagihan)}</div>
                      <div className="text-[10px] font-semibold text-[#15803D]">
                        Masuk {formatRupiah(stats.totalDiterima)} · Sisa {formatRupiah(stats.totalTunggakan)}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                      <th className="sticky left-0 z-20 bg-[#F6F8F5] w-[44px] min-w-[44px] max-w-[44px] px-3 py-3 font-medium text-center">
                        No
                      </th>
                      <th className="sticky left-[44px] z-20 bg-[#F6F8F5] max-w-[160px] sm:max-w-none px-3.5 py-3 font-medium border-r border-[#E0E5DF] shadow-[2px_0_4px_-2px_rgba(14,59,46,0.12)]">
                        Nama Anggota
                      </th>
                      <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Pinjaman Wajib</th>
                      <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Pinjaman Bebas</th>
                      <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Bunga Wajib (15%)</th>
                      <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Bunga Bebas (15%)</th>
                      <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Total Tagihan</th>
                      <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Dibayar</th>
                      <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Sisa Total</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Tgl. Bayar</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Status</th>
                      {isAdmin && <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF1ED]">
                    {combinedRows.length === 0 ? (
                      <tr>
                        <td colSpan={isAdmin ? 12 : 11} className="px-5 py-10 text-center text-sm text-[#56665F]">
                          Belum ada tagihan pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      combinedRows.map((row, idx) => {
                        const statusLabel =
                          row.status === 'SUDAH_BAYAR'
                            ? '🟢 SUDAH BAYAR'
                            : row.status === 'CICILAN'
                              ? '🟡 CICILAN / BELUM LUNAS'
                              : '🔴 BELUM BAYAR';
                        const statusClass =
                          row.status === 'SUDAH_BAYAR'
                            ? 'text-[#15803D]'
                            : row.status === 'CICILAN'
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]';

                        return (
                          <tr key={row.anggotaId} className="group hover:bg-[#FAFBFA]">
                            <td className="sticky left-0 z-[5] bg-white group-hover:bg-[#FAFBFA] w-[44px] min-w-[44px] max-w-[44px] px-3 py-3 text-xs text-[#56665F] tabular-nums text-center">
                              {idx + 1}
                            </td>
                            <td className="sticky left-[44px] z-[5] bg-white group-hover:bg-[#FAFBFA] max-w-[160px] sm:max-w-none px-3.5 py-3 border-r border-[#E0E5DF] shadow-[2px_0_4px_-2px_rgba(14,59,46,0.10)]">
                              <p className="text-xs font-semibold text-[#17231E] truncate sm:whitespace-nowrap">
                                {row.anggotaNama}
                              </p>
                              <p className="font-mono text-[11px] text-[#73837C] truncate sm:whitespace-nowrap">
                                {row.nomorAnggota ? `${row.nomorAnggota} · ` : ''}
                                {row.kodeList.join(' + ')}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#17231E] tabular-nums whitespace-nowrap">
                              {row.dasarPokokWajib > 0 ? formatRupiah(row.dasarPokokWajib) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#17231E] tabular-nums whitespace-nowrap">
                              {row.dasarPokokBebas > 0 ? formatRupiah(row.dasarPokokBebas) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#56665F] tabular-nums whitespace-nowrap">
                              {row.bungaWajib > 0 ? formatRupiah(row.bungaWajib) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#56665F] tabular-nums whitespace-nowrap">
                              {row.bungaBebas > 0 ? formatRupiah(row.bungaBebas) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-bold text-[#0E3B2E] tabular-nums whitespace-nowrap">
                              {formatRupiah(row.totalBunga)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#15803D] tabular-nums whitespace-nowrap">
                              {formatRupiah(row.totalDibayar)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#17231E] tabular-nums whitespace-nowrap">
                              {formatRupiah(row.totalSisa)}
                            </td>
                            <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                              {formatTanggal(row.latestPayDate)}
                            </td>
                            <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${statusClass}`}>
                              {statusLabel}
                            </td>
                            {isAdmin && (
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {row.totalSisa > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPayDate(getTodayISO());
                                        setConfirmPayCombined(row);
                                      }}
                                      className="px-3 py-1.5 text-xs font-semibold bg-[#0E3B2E] text-white rounded hover:bg-[#14503F] cursor-pointer"
                                    >
                                      Lunas ({formatRupiah(row.totalSisa)})
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-[#15803D] font-medium mr-1">
                                      Selesai
                                    </span>
                                  )}
                                  {row.totalDibayar > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const paidBills = row.bills.filter(
                                          (b) => b.bungaDibayar > 0 || Boolean(b.tanggalBayar),
                                        );
                                        setEditNewDate(row.latestPayDate || getTodayISO());
                                        setEditSyncKas(true);
                                        setEditDateTarget({
                                          label: `${row.anggotaNama} (${row.kodeList.join(' + ')})`,
                                          oldDate: row.latestPayDate,
                                          bills: paidBills,
                                        });
                                      }}
                                      className="p-1.5 text-[#56665F] hover:text-[#0E3B2E] rounded hover:bg-[#EEF5F1] cursor-pointer"
                                      title="Edit tanggal pembayaran"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {combinedRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-[#EEF5F1] border-t border-[#D4E0D8] text-xs font-bold text-[#0E3B2E]">
                        <td colSpan={2} className="px-4 py-3 text-right whitespace-nowrap">
                          TOTAL PERIODE INI
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatRupiah(combinedTotals.pinjamanWajib)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatRupiah(combinedTotals.pinjamanBebas)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatRupiah(combinedTotals.bungaWajib)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatRupiah(combinedTotals.bungaBebas)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatRupiah(stats.totalTagihan)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                          {formatRupiah(stats.totalDiterima)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B91C1C] whitespace-nowrap">
                          {formatRupiah(stats.totalTunggakan)}
                        </td>
                        <td colSpan={isAdmin ? 3 : 2} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          ) : (
            /* TABLE: RINCIAN PER JENIS PINJAMAN (WAJIB / BEBAS) */
            <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-[#EEF1ED]">
                {singleTypeBills.length === 0 ? (
                  <p className="px-4 py-10 text-center text-xs text-[#56665F]">
                    Tidak ada tagihan {typeFilter === 'WAJIB' ? 'Pinjaman Wajib' : 'Pinjaman Bebas'} pada periode ini.
                  </p>
                ) : (
                  singleTypeBills.map((t, idx) => {
                    const loan =
                      t.loanType === 'WAJIB'
                        ? data.pinjamanWajib.find((w) => w.id === t.loanId)
                        : data.pinjamanBebas.find((b) => b.id === t.loanId);
                    const statusLabel =
                      t.status === 'SUDAH_BAYAR'
                        ? 'Lunas'
                        : t.status === 'CICILAN'
                          ? 'Cicilan'
                          : 'Belum Bayar';
                    const statusClass =
                      t.status === 'SUDAH_BAYAR'
                        ? 'text-[#15803D]'
                        : t.status === 'CICILAN'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]';
                    return (
                      <div key={t.id} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-[#17231E] leading-snug">
                              <span className="text-[#73837C] font-mono mr-1.5">{idx + 1}.</span>
                              {t.anggotaNama}
                            </p>
                            <p className="font-mono text-[10px] text-[#73837C] mt-0.5 truncate">
                              {memberCodeMap.get(t.anggotaId) ? `${memberCodeMap.get(t.anggotaId)} · ` : ''}
                              {t.kodePinjaman}
                            </p>
                          </div>
                          <span className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${statusClass}`}>
                            {statusLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F6F8F5] px-3 py-2 text-[11px]">
                          <div className="min-w-0">
                            <p className="text-[#6B7A73] text-[10px]">Sisa Pokok</p>
                            <p className="font-mono font-medium text-[#17231E] tabular-nums truncate">
                              {formatRupiah(t.dasarPokok)}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[#6B7A73] text-[10px]">Bunga 15%</p>
                            <p className="font-mono font-semibold text-[#967326] tabular-nums truncate">
                              {formatRupiah(t.nominalBunga)}
                            </p>
                          </div>
                          <div className="min-w-0 text-right">
                            <p className="text-[#6B7A73] text-[10px]">Sisa Bunga</p>
                            <p className="font-mono font-bold text-[#B91C1C] tabular-nums truncate">
                              {formatRupiah(t.sisaBunga)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#56665F] tabular-nums truncate">
                            {t.tanggalBayar ? `Bayar: ${formatTanggal(t.tanggalBayar)}` : 'Belum dibayar'}
                          </span>
                          {isAdmin && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {t.sisaBunga > 0 && loan ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, t.loanType, 'BAYAR_BUNGA')}
                                  className="px-3 py-1.5 text-[11px] font-semibold bg-[#0E3B2E] text-white rounded-lg active:opacity-90 cursor-pointer"
                                >
                                  Bayar
                                </button>
                              ) : (
                                <span className="text-[11px] font-semibold text-[#15803D]">Selesai</span>
                              )}
                              {(t.bungaDibayar > 0 || Boolean(t.tanggalBayar)) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditNewDate(t.tanggalBayar || getTodayISO());
                                    setEditSyncKas(true);
                                    setEditDateTarget({
                                      label: `${t.anggotaNama} (${t.kodePinjaman})`,
                                      oldDate: t.tanggalBayar,
                                      bills: [t],
                                    });
                                  }}
                                  className="w-8 h-8 flex items-center justify-center text-[#56665F] border border-[#E0E5DF] rounded-lg cursor-pointer"
                                  aria-label="Edit tanggal pembayaran"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBill(t)}
                                className="w-8 h-8 flex items-center justify-center text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] rounded-lg cursor-pointer"
                                aria-label="Hapus tagihan"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                {singleTypeBills.length > 0 && (
                  <div className="bg-[#EEF5F1] px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold text-[#0E3B2E]">
                    <span>{typeFilter === 'WAJIB' ? 'TOTAL WAJIB' : 'TOTAL BEBAS'}</span>
                    <div className="text-right font-mono tabular-nums">
                      <div>{formatRupiah(singleTypeTotals.totalBunga)}</div>
                      <div className="text-[10px] font-semibold text-[#56665F]">
                        Pokok {formatRupiah(singleTypeTotals.totalDasarPokok)}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                      <th className="sticky left-0 z-20 bg-[#F6F8F5] w-[44px] min-w-[44px] max-w-[44px] px-3 py-3 font-medium text-center">
                        No
                      </th>
                      <th className="sticky left-[44px] z-20 bg-[#F6F8F5] max-w-[160px] sm:max-w-none px-3.5 py-3 font-medium border-r border-[#E0E5DF] shadow-[2px_0_4px_-2px_rgba(14,59,46,0.12)]">
                        Nama Anggota
                      </th>
                      <th className="px-4 py-3 font-medium">Kode</th>
                      <th className="px-4 py-3 font-medium text-right">Dasar Sisa Pokok</th>
                      <th className="px-4 py-3 font-medium text-right">Bunga 15%</th>
                      <th className="px-4 py-3 font-medium text-right">Dibayar</th>
                      <th className="px-4 py-3 font-medium text-right">Sisa Bunga</th>
                      <th className="px-4 py-3 font-medium">Tgl. Bayar</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      {isAdmin && <th className="px-4 py-3 font-medium text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF1ED]">
                    {singleTypeBills.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-5 py-10 text-center text-sm text-[#56665F]">
                          Tidak ada tagihan {typeFilter === 'WAJIB' ? 'Pinjaman Wajib' : 'Pinjaman Bebas'} pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      singleTypeBills.map((t, idx) => {
                        const loan =
                          t.loanType === 'WAJIB'
                            ? data.pinjamanWajib.find((w) => w.id === t.loanId)
                            : data.pinjamanBebas.find((b) => b.id === t.loanId);
                        const statusLabel =
                          t.status === 'SUDAH_BAYAR'
                            ? '🟢 SUDAH BAYAR'
                            : t.status === 'CICILAN'
                              ? '🟡 CICILAN / BELUM LUNAS'
                              : '🔴 BELUM BAYAR';
                        const statusClass =
                          t.status === 'SUDAH_BAYAR'
                            ? 'text-[#15803D]'
                            : t.status === 'CICILAN'
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]';

                        return (
                          <tr key={t.id} className="group hover:bg-[#FAFBFA]">
                            <td className="sticky left-0 z-[5] bg-white group-hover:bg-[#FAFBFA] w-[44px] min-w-[44px] max-w-[44px] px-3 py-3 text-xs text-[#56665F] tabular-nums text-center">
                              {idx + 1}
                            </td>
                            <td className="sticky left-[44px] z-[5] bg-white group-hover:bg-[#FAFBFA] max-w-[160px] sm:max-w-none px-3.5 py-3 border-r border-[#E0E5DF] shadow-[2px_0_4px_-2px_rgba(14,59,46,0.10)]">
                              <p className="text-xs font-medium text-[#17231E] truncate sm:whitespace-nowrap">
                                {t.anggotaNama}
                              </p>
                              {memberCodeMap.get(t.anggotaId) && (
                                <p className="font-mono text-[11px] text-[#73837C] truncate sm:whitespace-nowrap">
                                  {memberCodeMap.get(t.anggotaId)}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs font-mono text-[#56665F] whitespace-nowrap">
                              {t.kodePinjaman}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#17231E] tabular-nums whitespace-nowrap">
                              {formatRupiah(t.dasarPokok)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#967326] tabular-nums whitespace-nowrap">
                              {formatRupiah(t.nominalBunga)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-[#15803D] tabular-nums whitespace-nowrap">
                              {formatRupiah(t.bungaDibayar)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#17231E] tabular-nums whitespace-nowrap">
                              {formatRupiah(t.sisaBunga)}
                            </td>
                            <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                              {formatTanggal(t.tanggalBayar)}
                            </td>
                            <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${statusClass}`}>
                              {statusLabel}
                            </td>
                            {isAdmin && (
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  {t.sisaBunga > 0 && loan ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenPayment(loan, t.loanType, 'BAYAR_BUNGA')}
                                      className="px-3 py-1 text-xs font-semibold bg-[#0E3B2E] text-white rounded hover:bg-[#14503F] cursor-pointer"
                                    >
                                      Bayar
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-[#73837C] mr-1">Selesai</span>
                                  )}
                                  {(t.bungaDibayar > 0 || Boolean(t.tanggalBayar)) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditNewDate(t.tanggalBayar || getTodayISO());
                                        setEditSyncKas(true);
                                        setEditDateTarget({
                                          label: `${t.anggotaNama} (${t.kodePinjaman})`,
                                          oldDate: t.tanggalBayar,
                                          bills: [t],
                                        });
                                      }}
                                      className="p-1 text-[#56665F] hover:text-[#0E3B2E] rounded hover:bg-[#EEF5F1] cursor-pointer"
                                      title="Edit tanggal pembayaran"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBill(t)}
                                    className="p-1 text-[#56665F] hover:text-[#B91C1C] rounded hover:bg-[#FEF2F2] cursor-pointer"
                                    title="Hapus tagihan ini"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {singleTypeBills.length > 0 && (
                    <tfoot>
                      <tr className="bg-[#EEF5F1] border-t border-[#D4E0D8] text-xs font-bold text-[#0E3B2E]">
                        <td colSpan={3} className="px-4 py-3 text-right">
                          {typeFilter === 'WAJIB'
                            ? 'TOTAL PINJAMAN WAJIB'
                            : 'TOTAL PINJAMAN BEBAS'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#17231E]">
                          {formatRupiah(singleTypeTotals.totalDasarPokok)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#967326]">
                          {formatRupiah(singleTypeTotals.totalBunga)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#15803D]">
                          {formatRupiah(singleTypeTotals.totalDibayar)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#B91C1C]">
                          {formatRupiah(singleTypeTotals.totalSisa)}
                        </td>
                        <td colSpan={isAdmin ? 3 : 2} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal One-Click Combined Pay */}
      {confirmPayCombined && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">Konfirmasi Lunas Gabungan</h3>
              <button
                type="button"
                onClick={() => setConfirmPayCombined(null)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <p className="text-xs text-[#56665F]">
                Pembayaran bunga gabungan untuk <strong>{confirmPayCombined.anggotaNama}</strong>{' '}
                pada periode <strong>{selectedPeriod?.namaPeriode}</strong>. Pencatatan di Kas Masuk
                tetap dipisahkan antara <strong>Bunga Pinjaman Wajib</strong> dan{' '}
                <strong>Bunga Pinjaman Bebas</strong>.
              </p>
              <div className="border border-[#E0E5DF] rounded-lg divide-y divide-[#EEF1ED] text-xs">
                {confirmPayCombined.bills
                  .filter((b) => b.sisaBunga > 0)
                  .map((b) => (
                    <div key={b.id} className="px-3.5 py-2.5 flex justify-between">
                      <span>
                        {b.loanType === 'WAJIB' ? 'Bunga Wajib' : 'Bunga Bebas'} ({b.kodePinjaman})
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatRupiah(b.sisaBunga)}
                      </span>
                    </div>
                  ))}
                <div className="px-3.5 py-3 flex justify-between bg-[#EEF5F1] text-sm font-bold text-[#0E3B2E]">
                  <span>Total Dibayar</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(confirmPayCombined.totalSisa)}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Tanggal Pembayaran
                </label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E0E5DF]">
                <button
                  type="button"
                  onClick={() => setConfirmPayCombined(null)}
                  className="px-4 py-2 text-sm font-medium border border-[#D4DCD4] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmCombinedPay}
                  className="px-5 py-2 text-sm font-semibold bg-[#0E3B2E] text-white rounded-lg hover:bg-[#14503F] cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Memproses...' : 'Konfirmasi Lunas'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Create Period */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">Buat Periode 6 Bulan Baru</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreatePeriod} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Nama Periode
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={namaPeriode}
                  onChange={(e) => setNamaPeriode(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Tanggal Rahina Anggarkasih Julungwangi (Kalender Bali)
                </label>
                <input
                  type="date"
                  required
                  value={tanggalRahina}
                  onChange={(e) => setTanggalRahina(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
                <p className="mt-1 text-[11px] text-[#56665F]">
                  Pastikan tanggal sesuai kalender Bali resmi. Sistem tidak menetapkan tanggal
                  secara otomatis.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">Tahun</label>
                  <input
                    type="number"
                    required
                    min={2000}
                    max={2200}
                    value={tahun}
                    onChange={(e) => setTahun(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">
                    Periode Ke-
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={10}
                    value={periodeKe}
                    onChange={(e) => setPeriodeKe(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Aturan Umur Pinjaman
                </label>
                <select
                  value={minMonths}
                  onChange={(e) => setMinMonths(Number(e.target.value))}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                >
                  <option value={6}>Minimal 6 bulan sebelum periode (Disarankan)</option>
                  <option value={5}>Minimal 5 bulan (jika Rahina lebih awal)</option>
                  <option value={0}>Semua pinjaman sebelum tanggal periode</option>
                </select>
              </div>
              <div className="p-3 rounded-lg bg-[#F6F8F5] border border-[#E0E5DF] text-xs text-[#17231E] space-y-1">
                <p>
                  Akan menghasilkan tagihan bunga <strong>15%</strong> untuk{' '}
                  <strong>{eligibleWajibForModal.length} pinjaman wajib</strong> dan{' '}
                  <strong>{eligibleBebasForModal.length} pinjaman bebas</strong>
                  {minMonths > 0 ? (
                    <>
                      {' '}
                      yang sudah berjalan minimal <strong>{minMonths} bulan</strong> per tanggal
                      rahina.
                    </>
                  ) : (
                    <> yang dipinjam sebelum tanggal rahina.</>
                  )}
                </p>
                {tanggalRahina && skippedLoansForModal > 0 && (
                  <p className="text-[11px] text-[#56665F]">
                    {skippedLoansForModal} pinjaman lain otomatis dilewati karena tanggal pinjaman
                    setelah{minMonths > 0 ? ` atau belum mencapai ${minMonths} bulan dari` : ' / sama dengan'} tanggal periode ini.
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E0E5DF]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium border border-[#D4DCD4] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 text-sm font-medium bg-[#0E3B2E] text-white rounded-lg hover:bg-[#14503F] cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Membuat...' : 'Buat & Hasilkan Tagihan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeletePeriode)}
        title="Hapus Periode & Semua Tagihannya?"
        description={`Periode "${confirmDeletePeriode?.namaPeriode}" beserta seluruh tagihan bunga di dalamnya akan dihapus permanen.`}
        confirmLabel="Ya, Hapus Periode"
        busy={busy}
        onConfirm={handleDeletePeriode}
        onClose={() => setConfirmDeletePeriode(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteBill)}
        title="Hapus Tagihan Bunga Ini?"
        description={`Tagihan ${confirmDeleteBill?.kodePinjaman} milik ${confirmDeleteBill?.anggotaNama} sebesar ${formatRupiah(confirmDeleteBill?.nominalBunga || 0)} akan dihapus permanen.`}
        confirmLabel="Ya, Hapus"
        busy={busy}
        onConfirm={handleDeleteBill}
        onClose={() => setConfirmDeleteBill(null)}
      />

      {/* Modal Edit Tanggal Pembayaran Bunga */}
      {editDateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">Edit Tanggal Pembayaran</h3>
              <button
                type="button"
                onClick={() => setEditDateTarget(null)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditDate} className="p-6 space-y-4 text-sm">
              <div className="rounded-lg bg-[#F6F8F5] border border-[#E0E5DF] px-3.5 py-2.5 text-xs space-y-1">
                <p className="font-semibold text-[#17231E]">{editDateTarget.label}</p>
                <p className="text-[#56665F]">
                  Periode: <strong>{selectedPeriod?.namaPeriode}</strong>
                </p>
                <p className="text-[#56665F]">
                  Tanggal sebelumnya:{' '}
                  <strong className="tabular-nums">
                    {formatTanggal(editDateTarget.oldDate)}
                  </strong>
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Tanggal Pembayaran Baru
                </label>
                <input
                  type="date"
                  required
                  value={editNewDate}
                  onChange={(e) => setEditNewDate(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
              </div>
              <label className="flex items-start gap-2.5 text-xs text-[#56665F] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={editSyncKas}
                  onChange={(e) => setEditSyncKas(e.target.checked)}
                  className="mt-0.5 rounded border-[#CFD8D0] text-[#0E3B2E] focus:ring-[#0E3B2E]"
                />
                <span>
                  Ikut perbarui tanggal pada catatan <strong>Kas Masuk</strong> &amp;{' '}
                  <strong>Riwayat Pembayaran</strong> yang sesuai agar Laporan Keuangan tetap
                  akurat.
                </span>
              </label>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E0E5DF]">
                <button
                  type="button"
                  onClick={() => setEditDateTarget(null)}
                  className="px-4 py-2 text-sm font-medium border border-[#D4DCD4] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 text-sm font-semibold bg-[#0E3B2E] text-white rounded-lg hover:bg-[#14503F] cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : 'Simpan Tanggal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
