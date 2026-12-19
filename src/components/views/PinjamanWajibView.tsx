import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { AppDataState, PinjamanWajib } from '../../types';
import { calculatePeriodInterest, getLoanBreakdown } from '../../utils/finance';
import { createPinjamanWajib, deletePinjaman } from '../../services/firestoreService';
import { ConfirmDialog } from '../ConfirmDialog';
import { PaymentMode } from '../PaymentModal';
import {
  formatRupiah,
  formatTanggal,
  generateLoanCode,
  getTodayISO,
  parseNonNegativeInt,
} from '../../utils/format';

interface PinjamanWajibViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onOpenPayment: (loan: PinjamanWajib, loanType: 'WAJIB', mode: PaymentMode) => void;
}

export function PinjamanWajibView({
  data,
  isAdmin,
  onNotify,
  onOpenPayment,
}: PinjamanWajibViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AKTIF' | 'LUNAS'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PinjamanWajib | null>(null);
  const [busy, setBusy] = useState(false);

  const [anggotaId, setAnggotaId] = useState('');
  const [pokokAwal, setPokokAwal] = useState('1000000');
  const [sukuBunga, setSukuBunga] = useState(String(data.pengaturan.sukuBungaDefault || 15));
  const [tanggalMulai, setTanggalMulai] = useState(getTodayISO());
  const [keterangan, setKeterangan] = useState('');

  const latestPeriod = useMemo(
    () => [...data.periode].sort((a, b) => b.tanggalRahina.localeCompare(a.tanggalRahina))[0],
    [data.periode],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.pinjamanWajib
      .filter((p) => (statusFilter === 'ALL' ? true : p.status === statusFilter))
      .filter(
        (p) =>
          !q ||
          p.anggotaNama.toLowerCase().includes(q) ||
          p.kodePinjaman.toLowerCase().includes(q),
      )
      .map((loan) => {
        const bd = getLoanBreakdown(loan, 'WAJIB', data.tagihan, latestPeriod?.id);
        const latestBill = data.tagihan
          .filter((t) => t.loanId === loan.id && t.loanType === 'WAJIB')
          .sort((a, b) => b.tanggalRahina.localeCompare(a.tanggalRahina))[0];

        let statusLabel = '🟢 SUDAH BAYAR';
        let statusTone = 'text-[#15803D]';
        if (loan.status === 'LUNAS') {
          statusLabel = '🟢 LUNAS';
          statusTone = 'text-[#15803D]';
        } else if (bd.totalBungaBelumBayar > 0) {
          const hasPartial = bd.tagihanBelumBayar.some((t) => t.bungaDibayar > 0);
          if (hasPartial) {
            statusLabel = '🟡 CICILAN / BELUM LUNAS';
            statusTone = 'text-[#B45309]';
          } else {
            statusLabel = '🔴 BELUM BAYAR';
            statusTone = 'text-[#B91C1C]';
          }
        }

        const nextEstInterest =
          loan.status === 'LUNAS'
            ? 0
            : calculatePeriodInterest(loan.sisaPokok, loan.sukuBungaPersen);

        return { loan, bd, latestBill, statusLabel, statusTone, nextEstInterest };
      });
  }, [data.pinjamanWajib, data.tagihan, latestPeriod?.id, search, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = data.anggota.find((a) => a.id === anggotaId);
    if (!member) {
      onNotify('Pilih anggota terlebih dahulu.', 'error');
      return;
    }
    const pokok = parseNonNegativeInt(pokokAwal);
    if (pokok <= 0) {
      onNotify('Pokok pinjaman harus lebih dari Rp0.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createPinjamanWajib({
        kodePinjaman: generateLoanCode(
          'PW',
          data.pinjamanWajib.map((p) => p.kodePinjaman),
        ),
        anggotaId: member.id,
        anggotaNama: member.nama,
        pokokAwal: pokok,
        sukuBungaPersen: Number(sukuBunga) || 15,
        tanggalMulai,
        keterangan,
      });
      setModalOpen(false);
      onNotify(`Pinjaman wajib untuk ${member.nama} berhasil ditambahkan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah pinjaman wajib.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deletePinjaman('WAJIB', deleteTarget);
      onNotify(`Pinjaman wajib ${deleteTarget.kodePinjaman} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus pinjaman wajib.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="text-[11px] sm:text-xs text-[#56665F] leading-relaxed max-w-3xl">
          <strong className="text-[#0E3B2E]">Ketentuan Pinjaman Wajib:</strong> Bunga tetap{' '}
          <strong>15% setiap 6 bulan</strong> dari <em>sisa pokok</em> tanpa bunga berbunga.
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setAnggotaId(data.anggota[0]?.id || '');
              setPokokAwal('1000000');
              setSukuBunga(String(data.pengaturan.sukuBungaDefault || 15));
              setTanggalMulai(getTodayISO());
              setKeterangan('');
              setModalOpen(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Pinjaman Wajib
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#73837C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari anggota atau kode..."
            className="w-full pl-10 pr-4 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
          />
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#E9EDE7] rounded-xl sm:rounded-lg w-full sm:w-auto sm:self-start">
          {(['ALL', 'AKTIF', 'LUNAS'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg sm:rounded-md transition-colors cursor-pointer whitespace-nowrap text-center ${
                statusFilter === st
                  ? 'bg-white text-[#0E3B2E] shadow-xs'
                  : 'text-[#56665F] hover:text-[#17231E]'
              }`}
            >
              {st === 'ALL' ? 'Semua' : st === 'AKTIF' ? 'Aktif' : 'Lunas'}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[#EEF1ED]">
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#56665F]">
              Belum ada data pinjaman wajib.
            </p>
          ) : (
            rows.map(({ loan, bd, latestBill, statusLabel, statusTone, nextEstInterest }, idx) => {
              const displayBunga =
                bd.totalBungaBelumBayar > 0 ? bd.totalBungaBelumBayar : nextEstInterest;
              return (
                <div key={loan.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[#17231E] leading-snug">
                        <span className="text-[#73837C] font-mono mr-1.5">{idx + 1}.</span>
                        {loan.anggotaNama}
                      </p>
                      <p className="font-mono text-[10px] text-[#73837C] mt-0.5 truncate">
                        {loan.kodePinjaman}
                        {loan.isDemo ? ' · contoh' : ''}
                      </p>
                    </div>
                    <span className={`text-[10px] font-bold whitespace-nowrap shrink-0 ${statusTone}`}>
                      {statusLabel.replace(/^[🟢🟡🔴]\s*/, '')}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F6F8F5] px-3 py-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="text-[#6B7A73] text-[10px]">Sisa Pokok</p>
                      <p className="font-mono font-semibold text-[#17231E] tabular-nums truncate">
                        {formatRupiah(loan.sisaPokok)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[#6B7A73] text-[10px]">Bunga 15%</p>
                      <p className="font-mono font-semibold text-[#967326] tabular-nums truncate">
                        {formatRupiah(displayBunga)}
                      </p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[#6B7A73] text-[10px]">Tagihan</p>
                      <p className="font-mono font-bold text-[#0E3B2E] tabular-nums truncate">
                        {formatRupiah(loan.status === 'LUNAS' ? 0 : loan.sisaPokok + bd.totalBungaBelumBayar)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#6B7A73] tabular-nums">
                    <span className="truncate">
                      Jatuh tempo:{' '}
                      {latestBill
                        ? formatTanggal(latestBill.tanggalRahina)
                        : data.pengaturan.nextRahinaDate
                          ? formatTanggal(data.pengaturan.nextRahinaDate)
                          : '—'}
                    </span>
                    {loan.tanggalLunas || latestBill?.tanggalBayar ? (
                      <span className="shrink-0">
                        Bayar {formatTanggal(loan.tanggalLunas || latestBill?.tanggalBayar)}
                      </span>
                    ) : null}
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {loan.status === 'LUNAS' ? (
                        <span className="text-[11px] text-[#73837C] flex-1">Arsip Lunas</span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenPayment(loan, 'WAJIB', 'BAYAR_BUNGA')}
                            className="flex-1 py-1.5 text-[11px] font-semibold bg-[#0E3B2E] text-white rounded-lg cursor-pointer"
                          >
                            Bayar Bunga
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPayment(loan, 'WAJIB', 'BAYAR_POKOK')}
                            className="px-3 py-1.5 text-[11px] font-medium border border-[#CFD8D0] text-[#17231E] rounded-lg cursor-pointer"
                          >
                            Pokok
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPayment(loan, 'WAJIB', 'PELUNASAN')}
                            className="px-3 py-1.5 text-[11px] font-medium border border-[#D4C290] text-[#7E601D] bg-[#FBF9F2] rounded-lg cursor-pointer"
                          >
                            Lunas
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(loan)}
                        className="w-8 h-8 flex items-center justify-center text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] rounded-lg cursor-pointer shrink-0"
                        aria-label="Hapus pinjaman wajib"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                <th className="px-4 py-3 font-medium">No</th>
                <th className="px-4 py-3 font-medium">Nama Anggota</th>
                <th className="px-4 py-3 font-medium text-right">Pokok Pinjaman</th>
                <th className="px-4 py-3 font-medium text-right">Bunga 15%</th>
                <th className="px-4 py-3 font-medium text-right">Total Tagihan</th>
                <th className="px-4 py-3 font-medium">Periode</th>
                <th className="px-4 py-3 font-medium">Jatuh Tempo</th>
                <th className="px-4 py-3 font-medium">Tgl. Bayar</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Keterangan</th>
                {isAdmin && <th className="px-4 py-3 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-5 py-10 text-center text-sm text-[#56665F]">
                    Belum ada data pinjaman wajib.
                  </td>
                </tr>
              ) : (
                rows.map(({ loan, bd, latestBill, statusLabel, statusTone, nextEstInterest }, idx) => {
                  const displayBunga =
                    bd.totalBungaBelumBayar > 0 ? bd.totalBungaBelumBayar : nextEstInterest;
                  const displayTotal = loan.sisaPokok + bd.totalBungaBelumBayar;
                  return (
                    <tr key={loan.id} className="hover:bg-[#FAFBFA]">
                      <td className="px-4 py-3 text-xs text-[#56665F] tabular-nums">{idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-[#17231E] text-xs">{loan.anggotaNama}</p>
                        <p className="font-mono text-[11px] text-[#73837C]">
                          {loan.kodePinjaman}
                          {loan.isDemo ? ' · contoh' : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#17231E] tabular-nums whitespace-nowrap">
                        <p>{formatRupiah(loan.sisaPokok)}</p>
                        {loan.sisaPokok !== loan.pokokAwal && (
                          <p className="text-[11px] text-[#73837C]">
                            Awal {formatRupiah(loan.pokokAwal)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#967326] tabular-nums whitespace-nowrap">
                        {formatRupiah(displayBunga)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#17231E] tabular-nums whitespace-nowrap">
                        {formatRupiah(loan.status === 'LUNAS' ? 0 : displayTotal)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56665F] max-w-[160px] truncate">
                        {latestBill?.periodeNama || latestPeriod?.namaPeriode || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                        {latestBill
                          ? formatTanggal(latestBill.tanggalRahina)
                          : data.pengaturan.nextRahinaDate
                            ? formatTanggal(data.pengaturan.nextRahinaDate)
                            : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                        {loan.tanggalLunas
                          ? formatTanggal(loan.tanggalLunas)
                          : latestBill?.tanggalBayar
                            ? formatTanggal(latestBill.tanggalBayar)
                            : '—'}
                      </td>
                      <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${statusTone}`}>
                        {statusLabel}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56665F] max-w-[180px] truncate">
                        {loan.keterangan || '—'}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {loan.status === 'LUNAS' ? (
                              <span className="text-[11px] text-[#73837C] mr-1">Arsip Lunas</span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, 'WAJIB', 'BAYAR_BUNGA')}
                                  className="px-2.5 py-1 text-xs font-semibold bg-[#0E3B2E] text-white rounded hover:bg-[#14503F] cursor-pointer"
                                >
                                  Bayar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, 'WAJIB', 'BAYAR_POKOK')}
                                  className="px-2 py-1 text-xs font-medium border border-[#CFD8D0] text-[#17231E] rounded hover:bg-[#EEF2ED] cursor-pointer"
                                >
                                  Pokok
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, 'WAJIB', 'PELUNASAN')}
                                  className="px-2 py-1 text-xs font-medium border border-[#D4C290] text-[#7E601D] bg-[#FBF9F2] rounded hover:bg-[#F5EED8] cursor-pointer"
                                >
                                  Lunas
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(loan)}
                              className="p-1 text-[#56665F] hover:text-[#B91C1C] rounded hover:bg-[#FEF2F2] cursor-pointer"
                              title="Hapus pinjaman wajib"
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
          </table>
        </div>
      </div>

      {/* Add Loan Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">Tambah Pinjaman Wajib</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Pilih Anggota Keluarga
                </label>
                <select
                  required
                  value={anggotaId}
                  onChange={(e) => setAnggotaId(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                >
                  <option value="">-- Pilih Anggota --</option>
                  {data.anggota.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nomorAnggota} — {a.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">
                    Pokok Pinjaman (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={pokokAwal}
                    onChange={(e) => setPokokAwal(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">
                    Bunga / 6 Bulan (%)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={100}
                    step="0.5"
                    value={sukuBunga}
                    onChange={(e) => setSukuBunga(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                  />
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F6F8F5] border border-[#E0E5DF] text-xs flex justify-between">
                <span className="text-[#56665F]">Estimasi Bunga per Periode:</span>
                <strong className="font-mono text-[#0E3B2E] tabular-nums">
                  {formatRupiah(
                    calculatePeriodInterest(parseNonNegativeInt(pokokAwal), Number(sukuBunga) || 15),
                  )}
                </strong>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Tanggal Mulai
                </label>
                <input
                  type="date"
                  required
                  value={tanggalMulai}
                  onChange={(e) => setTanggalMulai(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Keterangan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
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
                  {busy ? 'Menyimpan...' : 'Simpan Pinjaman'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Pinjaman Wajib?"
        description={`Pinjaman ${deleteTarget?.kodePinjaman} milik ${deleteTarget?.anggotaNama} beserta seluruh tagihan bunga terkait akan dihapus permanen.`}
        confirmLabel="Ya, Hapus"
        busy={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
