import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Plus, RefreshCw, X } from 'lucide-react';
import {
  AppDataState,
  LoanType,
  PeriodePembayaran,
  PinjamanBebas,
  PinjamanWajib,
} from '../../types';
import {
  createPeriodeAndGenerateBills,
  generateMissingBillsForPeriod,
  togglePeriodeStatus,
} from '../../services/firestoreService';
import { PaymentMode } from '../PaymentModal';
import { formatRupiah, formatTanggal } from '../../utils/format';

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

  const [namaPeriode, setNamaPeriode] = useState('');
  const [tanggalRahina, setTanggalRahina] = useState(data.pengaturan.nextRahinaDate || '');
  const [tahun, setTahun] = useState(String(new Date().getFullYear()));
  const [periodeKe, setPeriodeKe] = useState('1');
  const [catatan, setCatatan] = useState('');

  const periodBills = useMemo(() => {
    if (!selectedPeriod) return [];
    return data.tagihan
      .filter((t) => t.periodeId === selectedPeriod.id)
      .filter((t) => (typeFilter === 'ALL' ? true : t.loanType === typeFilter))
      .sort((a, b) => a.anggotaNama.localeCompare(b.anggotaNama));
  }, [data.tagihan, selectedPeriod, typeFilter]);

  const stats = useMemo(() => {
    const all = selectedPeriod
      ? data.tagihan.filter((t) => t.periodeId === selectedPeriod.id)
      : [];
    const totalTagihan = all.reduce((a, b) => a + b.nominalBunga, 0);
    const totalDiterima = all.reduce((a, b) => a + b.bungaDibayar, 0);
    const totalTunggakan = all.reduce((a, b) => a + b.sisaBunga, 0);
    return { count: all.length, totalTagihan, totalDiterima, totalTunggakan };
  }, [data.tagihan, selectedPeriod]);

  const activeWajib = useMemo(
    () => data.pinjamanWajib.filter((p) => p.status !== 'LUNAS' && p.sisaPokok > 0),
    [data.pinjamanWajib],
  );
  const activeBebas = useMemo(
    () => data.pinjamanBebas.filter((p) => p.status !== 'LUNAS' && p.sisaPokok > 0),
    [data.pinjamanBebas],
  );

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
      });
      setSelectedId(res.periodeId);
      setModalOpen(false);
      onNotify(
        `Periode baru dibuat dengan ${res.countGenerated} tagihan bunga aktif (${formatRupiah(res.totalNominal)}).`,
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

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E0E5DF] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="max-w-3xl">
          <h3 className="text-sm font-semibold text-[#0E3B2E]">
            Periode Pembayaran 6 Bulan — Rahina Anggarkasih Julungwangi
          </h3>
          <p className="mt-1 text-xs text-[#56665F] leading-relaxed">
            Tanggal jatuh tempo selalu ditetapkan secara manual oleh pengurus sesuai kalender Bali.
            Membuat periode baru otomatis menghasilkan tagihan bunga <strong>15%</strong> untuk
            seluruh pinjaman wajib maupun bebas yang masih aktif (tanpa menghapus riwayat periode
            sebelumnya dan tanpa bunga berbunga).
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              const y = new Date().getFullYear();
              const nextKe =
                data.periode.filter((p) => p.tahun === y).length + 1;
              setTahun(String(y));
              setPeriodeKe(String(nextKe));
              setNamaPeriode(`Rahina Anggarkasih Julungwangi ${y} (Periode ${nextKe})`);
              setTanggalRahina(data.pengaturan.nextRahinaDate || '');
              setCatatan('');
              setModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Buat Periode Baru
          </button>
        )}
      </div>

      {sortedPeriods.length === 0 ? (
        <div className="bg-white border border-[#E0E5DF] rounded-xl p-10 text-center">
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
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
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

            {isAdmin && selectedPeriod && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSyncMissing}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#CFD8D0] rounded-lg hover:bg-[#F2F5F1] cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sinkron Pinjaman Aktif
                </button>
                <button
                  type="button"
                  onClick={handleToggleStatus}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#CFD8D0] rounded-lg hover:bg-[#F2F5F1] cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {selectedPeriod.status === 'AKTIF' ? 'Tandai Selesai' : 'Aktifkan Kembali'}
                </button>
              </div>
            )}
          </div>

          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E0E5DF] rounded-xl p-4">
              <p className="text-xs text-[#56665F]">Total Tagihan Periode</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#17231E] tabular-nums">
                {formatRupiah(stats.totalTagihan)}
              </p>
              <p className="text-xs text-[#73837C] mt-0.5">{stats.count} tagihan bunga</p>
            </div>
            <div className="bg-white border border-[#E0E5DF] rounded-xl p-4">
              <p className="text-xs text-[#56665F]">Total Diterima</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#15803D] tabular-nums">
                {formatRupiah(stats.totalDiterima)}
              </p>
              <p className="text-xs text-[#73837C] mt-0.5">Masuk ke pendapatan bunga</p>
            </div>
            <div className="bg-white border border-[#E0E5DF] rounded-xl p-4">
              <p className="text-xs text-[#56665F]">Total Tunggakan</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#B91C1C] tabular-nums">
                {formatRupiah(stats.totalTunggakan)}
              </p>
              <p className="text-xs text-[#73837C] mt-0.5">Tanpa bunga berbunga</p>
            </div>
            <div className="bg-white border border-[#E0E5DF] rounded-xl p-4">
              <p className="text-xs text-[#56665F]">Rahina Anggarkasih Julungwangi</p>
              <p className="mt-1 text-base font-semibold text-[#0E3B2E] tabular-nums">
                {selectedPeriod ? formatTanggal(selectedPeriod.tanggalRahina) : '—'}
              </p>
              <p className="text-xs text-[#73837C] mt-0.5">
                Status periode: {selectedPeriod?.status}
              </p>
            </div>
          </div>

          {/* Filter by loan type */}
          <div className="flex items-center gap-1 p-1 bg-[#E9EDE7] rounded-lg w-fit">
            {(['ALL', 'WAJIB', 'BEBAS'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-[#0E3B2E] shadow-sm'
                    : 'text-[#56665F] hover:text-[#17231E]'
                }`}
              >
                {t === 'ALL' ? 'Semua Jenis' : t === 'WAJIB' ? 'Pinjaman Wajib' : 'Pinjaman Bebas'}
              </button>
            ))}
          </div>

          {/* Billing Table */}
          <div className="bg-white border border-[#E0E5DF] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                    <th className="px-4 py-3 font-medium">No</th>
                    <th className="px-4 py-3 font-medium">Nama Anggota</th>
                    <th className="px-4 py-3 font-medium">Jenis / Kode</th>
                    <th className="px-4 py-3 font-medium text-right">Dasar Sisa Pokok</th>
                    <th className="px-4 py-3 font-medium text-right">Bunga</th>
                    <th className="px-4 py-3 font-medium text-right">Dibayar</th>
                    <th className="px-4 py-3 font-medium text-right">Sisa Bunga</th>
                    <th className="px-4 py-3 font-medium">Tgl. Bayar</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {isAdmin && <th className="px-4 py-3 font-medium text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1ED]">
                  {periodBills.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-10 text-center text-sm text-[#56665F]">
                        Tidak ada tagihan bunga pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    periodBills.map((t, idx) => {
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
                        <tr key={t.id} className="hover:bg-[#FAFBFA]">
                          <td className="px-4 py-3 text-xs text-[#56665F] tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-[#17231E] whitespace-nowrap">
                            {t.anggotaNama}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap">
                            {t.loanType === 'WAJIB' ? 'Wajib' : 'Bebas'} ·{' '}
                            <span className="font-mono">{t.kodePinjaman}</span>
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
                              {t.sisaBunga > 0 && loan ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, t.loanType, 'BAYAR_BUNGA')}
                                  className="px-3 py-1 text-xs font-semibold bg-[#0E3B2E] text-white rounded hover:bg-[#14503F] cursor-pointer"
                                >
                                  Bayar
                                </button>
                              ) : (
                                <span className="text-[11px] text-[#73837C]">Selesai</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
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
              <div className="p-3 rounded-lg bg-[#F6F8F5] border border-[#E0E5DF] text-xs text-[#17231E]">
                Akan menghasilkan tagihan bunga otomatis untuk{' '}
                <strong>{activeWajib.length} pinjaman wajib</strong> dan{' '}
                <strong>{activeBebas.length} pinjaman bebas</strong> yang masih aktif.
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
    </div>
  );
}
