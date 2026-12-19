import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarDays,
  FileDown,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  JenisTransaksiKegiatan,
  LaporanKegiatan,
  Pengaturan,
  TransaksiKegiatan,
} from '../../types';
import {
  createLaporanKegiatan,
  createTransaksiKegiatan,
  deleteLaporanKegiatan,
  deleteTransaksiKegiatan,
  updateLaporanKegiatan,
  updateTransaksiKegiatan,
} from '../../services/kegiatanService';
import { ActivityDailyGroup, exportActivityReportPDF } from '../../utils/export';
import {
  formatRupiah,
  formatTanggal,
  formatTanggalPanjang,
  getTodayISO,
  parseNonNegativeInt,
} from '../../utils/format';
import { ConfirmDialog } from '../ConfirmDialog';

interface LaporanKegiatanViewProps {
  pengaturan: Pengaturan;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function LaporanKegiatanView({
  pengaturan,
  isAdmin,
  onNotify,
}: LaporanKegiatanViewProps) {
  const today = getTodayISO();

  const [kegiatanList, setKegiatanList] = useState<LaporanKegiatan[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');

  const [transaksi, setTransaksi] = useState<TransaksiKegiatan[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);

  // Modals
  const [kegiatanModal, setKegiatanModal] = useState<{
    open: boolean;
    editing: LaporanKegiatan | null;
  }>({ open: false, editing: null });
  const [kegiatanForm, setKegiatanForm] = useState({
    namaKegiatan: '',
    tanggalMulai: today,
    tanggalSelesai: '',
    lokasi: '',
    penanggungJawab: '',
    saldoAwal: '0',
    keterangan: '',
  });
  const [savingKegiatan, setSavingKegiatan] = useState(false);

  const [txModal, setTxModal] = useState<{
    open: boolean;
    editing: TransaksiKegiatan | null;
    defaultJenis: JenisTransaksiKegiatan;
  }>({ open: false, editing: null, defaultJenis: 'PEMASUKAN' });
  const [txForm, setTxForm] = useState({
    tanggal: today,
    jenis: 'PEMASUKAN' as JenisTransaksiKegiatan,
    uraian: '',
    jumlah: '',
    keterangan: '',
  });
  const [savingTx, setSavingTx] = useState(false);

  const [deleteKegiatanTarget, setDeleteKegiatanTarget] = useState<LaporanKegiatan | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<TransaksiKegiatan | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Listen to list of standalone activity reports
  useEffect(() => {
    const q = query(collection(db, 'laporan_kegiatan'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LaporanKegiatan, 'id'>) }))
          .sort((a, b) => b.tanggalMulai.localeCompare(a.tanggalMulai));
        setKegiatanList(rows);
        setLoadingList(false);
        setSelectedId((prev) => {
          if (prev && rows.some((r) => r.id === prev)) return prev;
          return rows[0]?.id || '';
        });
      },
      (err) => {
        setLoadingList(false);
        handleFirestoreError(err, OperationType.LIST, 'laporan_kegiatan');
      },
    );
    return () => unsub();
  }, []);

  // Listen to transactions strictly scoped to the selected activity
  useEffect(() => {
    if (!selectedId) {
      setTransaksi([]);
      return;
    }
    setLoadingTx(true);
    const q = query(
      collection(db, 'transaksi_kegiatan'),
      where('kegiatanId', '==', selectedId),
      limit(500),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TransaksiKegiatan, 'id'>) }))
          .sort((a, b) => {
            const cmp = a.tanggal.localeCompare(b.tanggal);
            if (cmp !== 0) return cmp;
            return (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0);
          });
        setTransaksi(rows);
        setLoadingTx(false);
      },
      (err) => {
        setLoadingTx(false);
        handleFirestoreError(err, OperationType.LIST, 'transaksi_kegiatan');
      },
    );
    return () => unsub();
  }, [selectedId]);

  const activeKegiatan = useMemo(
    () => kegiatanList.find((k) => k.id === selectedId) || null,
    [kegiatanList, selectedId],
  );

  // Group transactions by date ascending with running balance
  const summary = useMemo(() => {
    const saldoAwal = activeKegiatan?.saldoAwal || 0;
    const byDate = new Map<string, TransaksiKegiatan[]>();
    for (const item of transaksi) {
      if (item.jumlah <= 0) continue;
      const list = byDate.get(item.tanggal) || [];
      list.push(item);
      byDate.set(item.tanggal, list);
    }

    const dates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
    let runningSaldo = saldoAwal;
    let totalPemasukan = 0;
    let totalPengeluaran = 0;

    const days: Array<
      ActivityDailyGroup & {
        pemasukanItems: TransaksiKegiatan[];
        pengeluaranItems: TransaksiKegiatan[];
      }
    > = dates.map((tgl) => {
      const items = byDate.get(tgl) || [];
      const pemasukanItems = items.filter((i) => i.jenis === 'PEMASUKAN');
      const pengeluaranItems = items.filter((i) => i.jenis === 'PENGELUARAN');
      const totalMasuk = pemasukanItems.reduce((a, b) => a + b.jumlah, 0);
      const totalKeluar = pengeluaranItems.reduce((a, b) => a + b.jumlah, 0);
      totalPemasukan += totalMasuk;
      totalPengeluaran += totalKeluar;
      runningSaldo += totalMasuk - totalKeluar;

      return {
        tanggal: tgl,
        pemasukanItems,
        pengeluaranItems,
        pemasukan: pemasukanItems.map((i) => ({
          uraian: i.uraian,
          keterangan: i.keterangan,
          jumlah: i.jumlah,
        })),
        pengeluaran: pengeluaranItems.map((i) => ({
          uraian: i.uraian,
          keterangan: i.keterangan,
          jumlah: i.jumlah,
        })),
        totalMasuk,
        totalKeluar,
        saldoSampaiHariIni: runningSaldo,
      };
    });

    return {
      saldoAwal,
      days,
      totalPemasukan,
      totalPengeluaran,
      sisaSaldoAkhir: saldoAwal + totalPemasukan - totalPengeluaran,
    };
  }, [activeKegiatan, transaksi]);

  const periodeLabel = useMemo(() => {
    if (!activeKegiatan) return '—';
    if (
      activeKegiatan.tanggalSelesai &&
      activeKegiatan.tanggalSelesai !== activeKegiatan.tanggalMulai
    ) {
      return `${formatTanggalPanjang(activeKegiatan.tanggalMulai)} s.d. ${formatTanggalPanjang(activeKegiatan.tanggalSelesai)}`;
    }
    return formatTanggalPanjang(activeKegiatan.tanggalMulai);
  }, [activeKegiatan]);

  // Handlers
  const openCreateKegiatan = () => {
    setKegiatanForm({
      namaKegiatan: '',
      tanggalMulai: today,
      tanggalSelesai: '',
      lokasi: '',
      penanggungJawab: '',
      saldoAwal: '0',
      keterangan: '',
    });
    setKegiatanModal({ open: true, editing: null });
  };

  const openEditKegiatan = (kg: LaporanKegiatan) => {
    setKegiatanForm({
      namaKegiatan: kg.namaKegiatan,
      tanggalMulai: kg.tanggalMulai,
      tanggalSelesai: kg.tanggalSelesai || '',
      lokasi: kg.lokasi || '',
      penanggungJawab: kg.penanggungJawab || '',
      saldoAwal: String(kg.saldoAwal || 0),
      keterangan: kg.keterangan || '',
    });
    setKegiatanModal({ open: true, editing: kg });
  };

  const handleSaveKegiatan = async (e: FormEvent) => {
    e.preventDefault();
    setSavingKegiatan(true);
    try {
      const payload = {
        namaKegiatan: kegiatanForm.namaKegiatan,
        tanggalMulai: kegiatanForm.tanggalMulai,
        tanggalSelesai: kegiatanForm.tanggalSelesai,
        lokasi: kegiatanForm.lokasi,
        penanggungJawab: kegiatanForm.penanggungJawab,
        saldoAwal: parseNonNegativeInt(kegiatanForm.saldoAwal),
        keterangan: kegiatanForm.keterangan,
      };
      if (kegiatanModal.editing) {
        await updateLaporanKegiatan(kegiatanModal.editing, payload);
        onNotify('Laporan kegiatan berhasil diperbarui.');
      } else {
        const newId = await createLaporanKegiatan(payload);
        setSelectedId(newId);
        onNotify('Laporan kegiatan baru berhasil dibuat.');
      }
      setKegiatanModal({ open: false, editing: null });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan kegiatan.', 'error');
    } finally {
      setSavingKegiatan(false);
    }
  };

  const handleConfirmDeleteKegiatan = async () => {
    if (!deleteKegiatanTarget) return;
    setDeleting(true);
    try {
      await deleteLaporanKegiatan(deleteKegiatanTarget.id);
      onNotify('Laporan kegiatan beserta seluruh rinciannya telah dihapus.');
      setDeleteKegiatanTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus kegiatan.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const openAddTx = (jenis: JenisTransaksiKegiatan) => {
    setTxForm({
      tanggal: activeKegiatan?.tanggalMulai || today,
      jenis,
      uraian: '',
      jumlah: '',
      keterangan: '',
    });
    setTxModal({ open: true, editing: null, defaultJenis: jenis });
  };

  const openEditTx = (item: TransaksiKegiatan) => {
    setTxForm({
      tanggal: item.tanggal,
      jenis: item.jenis,
      uraian: item.uraian,
      jumlah: String(item.jumlah),
      keterangan: item.keterangan || '',
    });
    setTxModal({ open: true, editing: item, defaultJenis: item.jenis });
  };

  const handleSaveTx = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeKegiatan) return;
    setSavingTx(true);
    try {
      const jumlah = parseNonNegativeInt(txForm.jumlah);
      if (txModal.editing) {
        await updateTransaksiKegiatan(txModal.editing, {
          tanggal: txForm.tanggal,
          jenis: txForm.jenis,
          uraian: txForm.uraian,
          jumlah,
          keterangan: txForm.keterangan,
        });
        onNotify('Catatan kegiatan berhasil diperbarui.');
      } else {
        await createTransaksiKegiatan({
          kegiatanId: activeKegiatan.id,
          tanggal: txForm.tanggal,
          jenis: txForm.jenis,
          uraian: txForm.uraian,
          jumlah,
          keterangan: txForm.keterangan,
        });
        onNotify(
          txForm.jenis === 'PEMASUKAN'
            ? 'Pemasukan kegiatan berhasil ditambahkan.'
            : 'Pengeluaran kegiatan berhasil ditambahkan.',
        );
      }
      setTxModal({ open: false, editing: null, defaultJenis: txForm.jenis });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.', 'error');
    } finally {
      setSavingTx(false);
    }
  };

  const handleConfirmDeleteTx = async () => {
    if (!deleteTxTarget) return;
    setDeleting(true);
    try {
      await deleteTransaksiKegiatan(deleteTxTarget.id);
      onNotify('Catatan kegiatan berhasil dihapus.');
      setDeleteTxTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus catatan.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!activeKegiatan) return;
    await exportActivityReportPDF({
      namaOrganisasi: pengaturan.namaOrganisasi,
      subjudul: pengaturan.subjudul,
      namaKegiatan: activeKegiatan.namaKegiatan,
      periodeLabel,
      lokasi: activeKegiatan.lokasi,
      penanggungJawab: activeKegiatan.penanggungJawab,
      keterangan: activeKegiatan.keterangan,
      saldoAwal: summary.saldoAwal,
      days: summary.days,
      totalPemasukan: summary.totalPemasukan,
      totalPengeluaran: summary.totalPengeluaran,
      sisaSaldoAkhir: summary.sisaSaldoAkhir,
      namaKetua: pengaturan.namaKetua,
      namaBendahara: pengaturan.namaBendahara,
      namaMengetahui: pengaturan.namaMengetahui,
    });
    onNotify('PDF Laporan Kegiatan berhasil diunduh.');
  };

  return (
    <div className="space-y-5">
      {/* Controls & Independence Notice (hidden when printing) */}
      <div className="no-print bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="bg-[#F6F8F5] border border-[#E0E5DF] rounded-lg px-3.5 py-2.5 text-xs text-[#56665F]">
          <strong className="text-[#0E3B2E]">Catatan:</strong> Laporan kegiatan ini{' '}
          <strong className="text-[#17231E]">berdiri sendiri</strong> dan tidak terhubung otomatis
          dengan Kas Keuangan Arya Wang Bang Pinatih. Jika ada saldo yang ingin disinkronkan ke
          kas utama, silakan dicatat manual di menu Kas Masuk atau Kas Keluar.
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label className="block text-xs font-medium text-[#56665F] mb-1">
              Pilih Laporan Kegiatan
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                disabled={loadingList || kegiatanList.length === 0}
                className="flex-1 min-w-0 px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white disabled:bg-[#F2F5F1]"
              >
                {kegiatanList.length === 0 ? (
                  <option value="">Belum ada laporan kegiatan</option>
                ) : (
                  kegiatanList.map((kg) => (
                    <option key={kg.id} value={kg.id}>
                      {kg.namaKegiatan} ({formatTanggal(kg.tanggalMulai)})
                    </option>
                  ))
                )}
              </select>
              {isAdmin && activeKegiatan && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditKegiatan(activeKegiatan)}
                    title="Edit info kegiatan"
                    className="p-2 rounded-lg border border-[#CFD8D0] text-[#56665F] hover:text-[#0E3B2E] hover:bg-[#F2F5F1] cursor-pointer shrink-0"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteKegiatanTarget(activeKegiatan)}
                    title="Hapus laporan kegiatan"
                    className="p-2 rounded-lg border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openCreateKegiatan}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Kegiatan Baru
            </button>
          )}
        </div>

        {activeKegiatan && (
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-2.5 pt-3 border-t border-[#EEF1ED]">
            {isAdmin && (
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddTx('PEMASUKAN')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer whitespace-nowrap"
                >
                  <ArrowDownCircle className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Pemasukan</span>
                  <span className="hidden sm:inline">Tambah Pemasukan</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddTx('PENGELUARAN')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpCircle className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Pengeluaran</span>
                  <span className="hidden sm:inline">Tambah Pengeluaran</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">Cetak</span>
                <span className="hidden sm:inline">CETAK LAPORAN</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#967326] text-white text-xs font-semibold hover:bg-[#7E601D] cursor-pointer whitespace-nowrap"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">PDF</span>
                <span className="hidden sm:inline">DOWNLOAD PDF</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {!loadingList && !activeKegiatan && (
        <div className="bg-white border border-[#E0E5DF] rounded-xl p-10 text-center space-y-3">
          <CalendarDays className="w-10 h-10 text-[#9CA9A2] mx-auto" />
          <h3 className="text-base font-semibold text-[#17231E]">Belum Ada Laporan Kegiatan</h3>
          <p className="text-xs text-[#56665F] max-w-md mx-auto">
            Buat laporan kegiatan tersendiri (misalnya piodalan, rapat, atau acara keluarga) untuk
            mencatat pemasukan dan pengeluaran harian beserta sisa saldo akhir.
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateKegiatan}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] cursor-pointer mt-2"
            >
              <Plus className="w-4 h-4" />
              Buat Laporan Kegiatan Pertama
            </button>
          )}
        </div>
      )}

      {/* A4 Institutional Print Preview */}
      {activeKegiatan && (
        <div className="print-area bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-10 space-y-5 sm:space-y-6">
          {/* Letterhead */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-5 border-b-2 border-[#0E3B2E] pb-4 sm:pb-5">
            <img
              src="/assets/aistudio/image_b992239c.png"
              alt="Logo Arya Wang Bang Pinatih"
              className="w-14 h-14 sm:w-20 sm:h-20 object-contain shrink-0"
            />
            <div className="text-center sm:text-left">
              <h2 className="font-display text-xl sm:text-3xl font-bold text-[#0E3B2E] leading-tight">
                {pengaturan.namaOrganisasi}
              </h2>
              <p className="text-xs text-[#56665F] mt-1">{pengaturan.subjudul}</p>
            </div>
          </div>

          {/* Activity Title & Metadata */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-[#17231E]">
                Laporan Kegiatan: {activeKegiatan.namaKegiatan}
              </h3>
              <p className="text-xs text-[#56665F]">Tanggal Kegiatan: {periodeLabel}</p>
              {(activeKegiatan.lokasi || activeKegiatan.penanggungJawab) && (
                <p className="text-xs text-[#56665F] mt-0.5">
                  {[
                    activeKegiatan.lokasi ? `Lokasi: ${activeKegiatan.lokasi}` : '',
                    activeKegiatan.penanggungJawab
                      ? `Penanggung Jawab: ${activeKegiatan.penanggungJawab}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {activeKegiatan.keterangan && (
                <p className="text-xs text-[#56665F] mt-0.5">
                  Catatan: {activeKegiatan.keterangan}
                </p>
              )}
            </div>
            <p className="text-xs text-[#56665F] whitespace-nowrap">
              Tanggal Cetak: {formatTanggalPanjang(today)}
            </p>
          </div>

          {/* Saldo Awal Kegiatan (hanya tampil jika > 0) */}
          {summary.saldoAwal > 0 && (
            <div className="border border-[#E0E5DF] rounded-lg px-4 py-3 bg-[#F8FAF7] flex items-center justify-between text-xs">
              <span className="text-[#56665F] font-medium">Saldo Awal Kegiatan</span>
              <span className="font-mono text-sm font-semibold text-[#17231E] tabular-nums whitespace-nowrap">
                {formatRupiah(summary.saldoAwal)}
              </span>
            </div>
          )}

          {/* Daily Grouped Blocks */}
          {loadingTx ? (
            <div className="py-10 text-center text-xs text-[#56665F]">Memuat rincian transaksi...</div>
          ) : summary.days.length === 0 ? (
            <div className="border border-[#E0E5DF] bg-[#FAFBFA] rounded-lg px-4 py-8 text-center text-xs text-[#56665F]">
              Belum ada catatan pemasukan atau pengeluaran pada kegiatan ini.
            </div>
          ) : (
            <div className="space-y-6">
              {summary.days.map((day) => (
                <div
                  key={day.tanggal}
                  className="border border-[#D6DED6] rounded-lg overflow-hidden break-inside-avoid"
                >
                  {/* Date Header */}
                  <div className="bg-[#EEF3EE] px-4 py-2.5 border-b border-[#D6DED6] flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-[#0E3B2E]">
                      {formatTanggalPanjang(day.tanggal)}
                    </span>
                    <span className="text-[11px] font-medium text-[#56665F]">
                      {day.pemasukanItems.length + day.pengeluaranItems.length} transaksi
                    </span>
                  </div>

                  <div className="p-4 space-y-4 bg-white">
                    {/* Pemasukan per hari */}
                    {day.pemasukanItems.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-[11px] font-bold tracking-wide text-[#15803D]">
                          PEMASUKAN
                        </h4>
                        <div className="overflow-x-auto border border-[#E0E5DF] rounded-lg">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-[#15803D] text-white">
                                <th className="px-3 py-2 font-medium text-center w-10">No</th>
                                <th className="px-3 py-2 font-medium text-left">
                                  Sumber Pemasukan
                                </th>
                                <th className="px-3 py-2 font-medium text-right w-40 whitespace-nowrap">
                                  Jumlah
                                </th>
                                {isAdmin && (
                                  <th className="no-print px-2 py-2 font-medium text-center w-20">
                                    Aksi
                                  </th>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EEF1ED]">
                              {day.pemasukanItems.map((item, idx) => (
                                <tr key={item.id} className="odd:bg-white even:bg-[#FAFBFA]">
                                  <td className="px-3 py-2 text-center text-[#56665F]">
                                    {idx + 1}
                                  </td>
                                  <td className="px-3 py-2 text-[#17231E]">
                                    <span>{item.uraian}</span>
                                    {item.keterangan && (
                                      <span className="text-[#56665F]"> ({item.keterangan})</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-[#17231E]">
                                    {formatRupiah(item.jumlah)}
                                  </td>
                                  {isAdmin && (
                                    <td className="no-print px-2 py-2 text-center">
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openEditTx(item)}
                                          title="Edit"
                                          className="p-1 rounded text-[#56665F] hover:text-[#0E3B2E] hover:bg-[#EEF1ED] cursor-pointer"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeleteTxTarget(item)}
                                          title="Hapus"
                                          className="p-1 rounded text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="bg-[#F2F6F2] border-t border-[#D6DED6] font-bold text-[#15803D]">
                                <td colSpan={2} className="px-3 py-2 text-right">
                                  Total Pemasukan {formatTanggal(day.tanggal)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                                  {formatRupiah(day.totalMasuk)}
                                </td>
                                {isAdmin && <td className="no-print" />}
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Pengeluaran per hari */}
                    {day.pengeluaranItems.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-[11px] font-bold tracking-wide text-[#B91C1C]">
                          PENGELUARAN
                        </h4>
                        <div className="overflow-x-auto border border-[#E0E5DF] rounded-lg">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-[#B91C1C] text-white">
                                <th className="px-3 py-2 font-medium text-center w-10">No</th>
                                <th className="px-3 py-2 font-medium text-left">Keperluan</th>
                                <th className="px-3 py-2 font-medium text-right w-40 whitespace-nowrap">
                                  Jumlah
                                </th>
                                {isAdmin && (
                                  <th className="no-print px-2 py-2 font-medium text-center w-20">
                                    Aksi
                                  </th>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EEF1ED]">
                              {day.pengeluaranItems.map((item, idx) => (
                                <tr key={item.id} className="odd:bg-white even:bg-[#FAFBFA]">
                                  <td className="px-3 py-2 text-center text-[#56665F]">
                                    {idx + 1}
                                  </td>
                                  <td className="px-3 py-2 text-[#17231E]">
                                    <span>{item.uraian}</span>
                                    {item.keterangan && (
                                      <span className="text-[#56665F]"> ({item.keterangan})</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-[#17231E]">
                                    {formatRupiah(item.jumlah)}
                                  </td>
                                  {isAdmin && (
                                    <td className="no-print px-2 py-2 text-center">
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openEditTx(item)}
                                          title="Edit"
                                          className="p-1 rounded text-[#56665F] hover:text-[#0E3B2E] hover:bg-[#EEF1ED] cursor-pointer"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeleteTxTarget(item)}
                                          title="Hapus"
                                          className="p-1 rounded text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="bg-[#F8F3F3] border-t border-[#E6D6D6] font-bold text-[#B91C1C]">
                                <td colSpan={2} className="px-3 py-2 text-right">
                                  Total Pengeluaran {formatTanggal(day.tanggal)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                                  {formatRupiah(day.totalKeluar)}
                                </td>
                                {isAdmin && <td className="no-print" />}
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Ringkasan Harian */}
                    <div className="bg-[#F8FAF7] border border-[#DCE3DC] rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold">
                        {day.totalMasuk > 0 && (
                          <span className="text-[#15803D] font-mono tabular-nums whitespace-nowrap">
                            Masuk: {formatRupiah(day.totalMasuk)}
                          </span>
                        )}
                        {day.totalKeluar > 0 && (
                          <span className="text-[#B91C1C] font-mono tabular-nums whitespace-nowrap">
                            Keluar: {formatRupiah(day.totalKeluar)}
                          </span>
                        )}
                      </div>
                      <span className="font-bold text-[#0E3B2E] font-mono tabular-nums whitespace-nowrap">
                        Sisa s.d. {formatTanggal(day.tanggal)}: {formatRupiah(day.saldoSampaiHariIni)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Grand Total & SISA SALDO AKHIR (bold, bottom) */}
          <div className="border border-[#CFD8D0] rounded-lg overflow-hidden">
            {(summary.totalPemasukan > 0 || summary.totalPengeluaran > 0) && (
              <>
                <div
                  className={`grid grid-cols-1 ${
                    summary.totalPemasukan > 0 && summary.totalPengeluaran > 0
                      ? 'sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E0E5DF]'
                      : ''
                  } bg-[#F8FAF7] text-xs`}
                >
                  {summary.totalPemasukan > 0 && (
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <span className="font-semibold text-[#15803D]">Total Pemasukan</span>
                      <span className="font-mono text-sm font-bold text-[#15803D] tabular-nums whitespace-nowrap">
                        {formatRupiah(summary.totalPemasukan)}
                      </span>
                    </div>
                  )}
                  {summary.totalPengeluaran > 0 && (
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <span className="font-semibold text-[#B91C1C]">Total Pengeluaran</span>
                      <span className="font-mono text-sm font-bold text-[#B91C1C] tabular-nums whitespace-nowrap">
                        {formatRupiah(summary.totalPengeluaran)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="px-4 py-2 bg-white border-t border-[#E0E5DF] text-[11px] text-[#56665F] tabular-nums">
                  Perhitungan:{' '}
                  {[
                    summary.saldoAwal > 0 ? `Saldo Awal (${formatRupiah(summary.saldoAwal)})` : '',
                    summary.totalPemasukan > 0
                      ? `${summary.saldoAwal > 0 ? '+ ' : ''}Total Pemasukan (${formatRupiah(summary.totalPemasukan)})`
                      : '',
                    summary.totalPengeluaran > 0
                      ? `${
                          summary.saldoAwal > 0 || summary.totalPemasukan > 0 ? '− ' : '−'
                        }Total Pengeluaran (${formatRupiah(summary.totalPengeluaran)})`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                </div>
              </>
            )}
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0E3B2E] text-white flex items-center justify-between gap-3">
              <span className="text-xs sm:text-base font-bold tracking-wide">SISA SALDO AKHIR</span>
              <span className="font-mono text-base sm:text-xl font-bold text-[#E5CD8A] tabular-nums whitespace-nowrap">
                {formatRupiah(summary.sisaSaldoAkhir)}
              </span>
            </div>
          </div>

          {/* Signature Blocks (name first, then underline below) */}
          <div className="pt-8 grid grid-cols-1 sm:grid-cols-3 gap-8 text-center text-xs text-[#17231E]">
            <div>
              <p className="text-[#56665F]">Mengetahui,</p>
              <div className="h-16" />
              <p className="border-b border-[#9CA9A2] pb-1 font-semibold inline-block min-w-[160px]">
                {pengaturan.namaMengetahui || '( .......................... )'}
              </p>
            </div>
            <div>
              <p className="text-[#56665F]">
                {activeKegiatan.penanggungJawab ? 'Penanggung Jawab,' : 'Ketua / Pengurus,'}
              </p>
              <div className="h-16" />
              <p className="border-b border-[#9CA9A2] pb-1 font-semibold inline-block min-w-[160px]">
                {activeKegiatan.penanggungJawab ||
                  pengaturan.namaKetua ||
                  '( .......................... )'}
              </p>
            </div>
            <div>
              <p className="text-[#56665F]">Bendahara,</p>
              <div className="h-16" />
              <p className="border-b border-[#9CA9A2] pb-1 font-semibold inline-block min-w-[160px]">
                {pengaturan.namaBendahara || '( .......................... )'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create/Edit Kegiatan */}
      {kegiatanModal.open && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E0E5DF] w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EEF1ED] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0E3B2E]">
                {kegiatanModal.editing ? 'Edit Laporan Kegiatan' : 'Buat Laporan Kegiatan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setKegiatanModal({ open: false, editing: null })}
                className="text-[#56665F] hover:text-[#17231E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveKegiatan} className="p-5 space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-medium text-[#56665F] mb-1">
                  Nama Kegiatan *
                </label>
                <input
                  required
                  value={kegiatanForm.namaKegiatan}
                  onChange={(e) =>
                    setKegiatanForm((p) => ({ ...p, namaKegiatan: e.target.value }))
                  }
                  placeholder="Contoh: Piodalan Pura Keluarga 2026"
                  maxLength={150}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">
                    Tanggal Mulai *
                  </label>
                  <input
                    required
                    type="date"
                    value={kegiatanForm.tanggalMulai}
                    onChange={(e) =>
                      setKegiatanForm((p) => ({ ...p, tanggalMulai: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">
                    Tanggal Selesai (opsional)
                  </label>
                  <input
                    type="date"
                    value={kegiatanForm.tanggalSelesai}
                    onChange={(e) =>
                      setKegiatanForm((p) => ({ ...p, tanggalSelesai: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">
                    Lokasi (opsional)
                  </label>
                  <input
                    value={kegiatanForm.lokasi}
                    onChange={(e) => setKegiatanForm((p) => ({ ...p, lokasi: e.target.value }))}
                    placeholder="Contoh: Merajan / Balai Keluarga"
                    maxLength={150}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">
                    Penanggung Jawab (opsional)
                  </label>
                  <input
                    value={kegiatanForm.penanggungJawab}
                    onChange={(e) =>
                      setKegiatanForm((p) => ({ ...p, penanggungJawab: e.target.value }))
                    }
                    placeholder="Nama ketua panitia"
                    maxLength={120}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#56665F] mb-1">
                  Saldo Awal Kegiatan (Rp, opsional)
                </label>
                <input
                  inputMode="numeric"
                  value={kegiatanForm.saldoAwal}
                  onChange={(e) => setKegiatanForm((p) => ({ ...p, saldoAwal: e.target.value }))}
                  placeholder="0"
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#56665F] mb-1">
                  Catatan (opsional)
                </label>
                <textarea
                  rows={2}
                  value={kegiatanForm.keterangan}
                  onChange={(e) => setKegiatanForm((p) => ({ ...p, keterangan: e.target.value }))}
                  maxLength={400}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setKegiatanModal({ open: false, editing: null })}
                  className="px-4 py-2 rounded-lg border border-[#CFD8D0] text-xs font-semibold text-[#56665F] hover:bg-[#F2F5F1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingKegiatan}
                  className="px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] disabled:opacity-60 cursor-pointer"
                >
                  {savingKegiatan ? 'Menyimpan...' : 'Simpan Kegiatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create/Edit Transaksi Kegiatan */}
      {txModal.open && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E0E5DF] w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EEF1ED] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0E3B2E]">
                {txModal.editing
                  ? 'Edit Catatan Kegiatan'
                  : txForm.jenis === 'PEMASUKAN'
                    ? 'Tambah Pemasukan Kegiatan'
                    : 'Tambah Pengeluaran Kegiatan'}
              </h3>
              <button
                type="button"
                onClick={() => setTxModal({ open: false, editing: null, defaultJenis: 'PEMASUKAN' })}
                className="text-[#56665F] hover:text-[#17231E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="p-5 space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTxForm((p) => ({ ...p, jenis: 'PEMASUKAN' }))}
                  className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                    txForm.jenis === 'PEMASUKAN'
                      ? 'bg-[#15803D] border-[#15803D] text-white'
                      : 'bg-white border-[#CFD8D0] text-[#56665F]'
                  }`}
                >
                  Pemasukan
                </button>
                <button
                  type="button"
                  onClick={() => setTxForm((p) => ({ ...p, jenis: 'PENGELUARAN' }))}
                  className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                    txForm.jenis === 'PENGELUARAN'
                      ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                      : 'bg-white border-[#CFD8D0] text-[#56665F]'
                  }`}
                >
                  Pengeluaran
                </button>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#56665F] mb-1">Tanggal *</label>
                <input
                  required
                  type="date"
                  value={txForm.tanggal}
                  onChange={(e) => setTxForm((p) => ({ ...p, tanggal: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#56665F] mb-1">
                  {txForm.jenis === 'PEMASUKAN' ? 'Sumber Pemasukan *' : 'Keperluan *'}
                </label>
                <input
                  required
                  value={txForm.uraian}
                  onChange={(e) => setTxForm((p) => ({ ...p, uraian: e.target.value }))}
                  placeholder={
                    txForm.jenis === 'PEMASUKAN'
                      ? 'Contoh: Sumbangan semeton / Punia'
                      : 'Contoh: Belanja banten / Konsumsi'
                  }
                  maxLength={200}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#56665F] mb-1">
                  Jumlah (Rp) *
                </label>
                <input
                  required
                  inputMode="numeric"
                  value={txForm.jumlah}
                  onChange={(e) => setTxForm((p) => ({ ...p, jumlah: e.target.value }))}
                  placeholder="Contoh: 250000"
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#56665F] mb-1">
                  Keterangan Tambahan (opsional)
                </label>
                <input
                  value={txForm.keterangan}
                  onChange={(e) => setTxForm((p) => ({ ...p, keterangan: e.target.value }))}
                  maxLength={300}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setTxModal({ open: false, editing: null, defaultJenis: 'PEMASUKAN' })
                  }
                  className="px-4 py-2 rounded-lg border border-[#CFD8D0] text-xs font-semibold text-[#56665F] hover:bg-[#F2F5F1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingTx}
                  className={`px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-60 cursor-pointer ${
                    txForm.jenis === 'PEMASUKAN'
                      ? 'bg-[#15803D] hover:bg-[#166534]'
                      : 'bg-[#B91C1C] hover:bg-[#991B1B]'
                  }`}
                >
                  {savingTx ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Kegiatan */}
      <ConfirmDialog
        open={Boolean(deleteKegiatanTarget)}
        title="Hapus Laporan Kegiatan"
        description={`Laporan "${deleteKegiatanTarget?.namaKegiatan}" beserta seluruh catatan pemasukan dan pengeluarannya akan dihapus permanen.`}
        confirmLabel="Ya, Hapus Kegiatan"
        tone="danger"
        busy={deleting}
        onClose={() => setDeleteKegiatanTarget(null)}
        onConfirm={handleConfirmDeleteKegiatan}
      />

      {/* Confirm Delete Transaksi */}
      <ConfirmDialog
        open={Boolean(deleteTxTarget)}
        title="Hapus Catatan Kegiatan"
        description={`Catatan "${deleteTxTarget?.uraian}" sebesar ${formatRupiah(deleteTxTarget?.jumlah || 0)} akan dihapus permanen dari laporan kegiatan ini.`}
        confirmLabel="Ya, Hapus"
        tone="danger"
        busy={deleting}
        onClose={() => setDeleteTxTarget(null)}
        onConfirm={handleConfirmDeleteTx}
      />
    </div>
  );
}
