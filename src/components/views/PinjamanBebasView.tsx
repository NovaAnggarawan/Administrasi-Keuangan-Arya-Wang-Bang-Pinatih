import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { AppDataState, PinjamanBebas } from '../../types';
import { addMonthsISO, calculatePeriodInterest, getLoanBreakdown } from '../../utils/finance';
import { createPinjamanBebas, deletePinjaman } from '../../services/firestoreService';
import { ConfirmDialog } from '../ConfirmDialog';
import { PaymentMode } from '../PaymentModal';
import {
  formatRupiah,
  formatTanggal,
  generateLoanCode,
  getTodayISO,
  parseNonNegativeInt,
} from '../../utils/format';

interface PinjamanBebasViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onOpenPayment: (loan: PinjamanBebas, loanType: 'BEBAS', mode: PaymentMode) => void;
}

export function PinjamanBebasView({
  data,
  isAdmin,
  onNotify,
  onOpenPayment,
}: PinjamanBebasViewProps) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AKTIF' | 'CICILAN' | 'LUNAS'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PinjamanBebas | null>(null);
  const [busy, setBusy] = useState(false);

  const [anggotaId, setAnggotaId] = useState('');
  const [pokokAwal, setPokokAwal] = useState('1500000');
  const [sukuBunga, setSukuBunga] = useState(String(data.pengaturan.sukuBungaDefault || 15));
  const [tanggalPinjam, setTanggalPinjam] = useState(getTodayISO());
  const [jatuhTempo, setJatuhTempo] = useState('');
  const [keterangan, setKeterangan] = useState('');

  const latestPeriod = useMemo(
    () => [...data.periode].sort((a, b) => b.tanggalRahina.localeCompare(a.tanggalRahina))[0],
    [data.periode],
  );

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const p of data.pinjamanBebas) {
      if (p.tanggalPinjam && p.tanggalPinjam.length >= 4) set.add(p.tanggalPinjam.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data.pinjamanBebas]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.pinjamanBebas
      .filter((p) => (yearFilter === 'ALL' ? true : p.tanggalPinjam.startsWith(yearFilter)))
      .filter((p) => (statusFilter === 'ALL' ? true : p.status === statusFilter))
      .filter(
        (p) =>
          !q ||
          p.anggotaNama.toLowerCase().includes(q) ||
          p.kodePinjaman.toLowerCase().includes(q),
      )
      .map((loan) => {
        const bd = getLoanBreakdown(loan, 'BEBAS', data.tagihan, latestPeriod?.id);
        const dibayarPokok = loan.pokokAwal - loan.sisaPokok;
        return { loan, bd, dibayarPokok };
      });
  }, [data.pinjamanBebas, data.tagihan, latestPeriod?.id, yearFilter, search, statusFilter]);

  const tableTotals = useMemo(
    () => ({
      pokokAwal: rows.reduce((a, r) => a + r.loan.pokokAwal, 0),
      dibayarPokok: rows.reduce((a, r) => a + r.dibayarPokok, 0),
      sisaPokok: rows.reduce((a, r) => a + r.loan.sisaPokok, 0),
      tunggakanBunga: rows.reduce((a, r) => a + r.bd.totalBungaBelumBayar, 0),
    }),
    [rows],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = data.anggota.find((a) => a.id === anggotaId);
    if (!member) {
      onNotify('Pilih peminjam terlebih dahulu.', 'error');
      return;
    }
    const pokok = parseNonNegativeInt(pokokAwal);
    if (pokok <= 0) {
      onNotify('Jumlah pinjaman harus lebih dari Rp0.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createPinjamanBebas({
        kodePinjaman: generateLoanCode(
          'PB',
          data.pinjamanBebas.map((p) => p.kodePinjaman),
        ),
        anggotaId: member.id,
        anggotaNama: member.nama,
        pokokAwal: pokok,
        sukuBungaPersen: Number(sukuBunga) || 15,
        tanggalPinjam,
        jatuhTempo,
        keterangan,
      });
      setModalOpen(false);
      onNotify(`Pinjaman bebas untuk ${member.nama} berhasil ditambahkan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah pinjaman bebas.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deletePinjaman('BEBAS', deleteTarget);
      onNotify(`Pinjaman bebas ${deleteTarget.kodePinjaman} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus pinjaman bebas.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="text-[11px] sm:text-xs text-[#56665F] leading-relaxed max-w-3xl">
          <strong className="text-[#0E3B2E]">Ketentuan Pinjaman Bebas:</strong> Bunga{' '}
          <strong>15% setiap 6 bulan</strong> dari <em>sisa pokok pinjaman</em> yang belum
          dikembalikan.
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setAnggotaId(data.anggota[0]?.id || '');
              setPokokAwal('1500000');
              setSukuBunga(String(data.pengaturan.sukuBungaDefault || 15));
              setTanggalPinjam(getTodayISO());
              setJatuhTempo('');
              setKeterangan('');
              setModalOpen(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Pinjaman Bebas
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="grid grid-cols-12 sm:flex sm:flex-wrap items-center gap-2 flex-1">
          <div className="col-span-7 sm:col-span-auto relative sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
            <Search className="w-4 h-4 text-[#73837C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari peminjam..."
              className="w-full pl-9 pr-3 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
            />
          </div>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter tahun pinjaman bebas"
            className="col-span-5 sm:col-span-auto px-2.5 sm:px-3 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-xs sm:text-sm font-medium"
          >
            <option value="ALL">Semua Thn</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-4 sm:flex items-center gap-1 p-1 bg-[#E9EDE7] rounded-xl sm:rounded-lg w-full sm:w-auto sm:self-start">
          {(['ALL', 'AKTIF', 'CICILAN', 'LUNAS'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg sm:rounded-md transition-colors cursor-pointer whitespace-nowrap text-center ${
                statusFilter === st
                  ? 'bg-white text-[#0E3B2E] shadow-xs'
                  : 'text-[#56665F] hover:text-[#17231E]'
              }`}
            >
              {st === 'ALL'
                ? 'Semua'
                : st === 'AKTIF'
                  ? 'Aktif'
                  : st === 'CICILAN'
                    ? 'Cicilan'
                    : 'Lunas'}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[#EEF1ED]">
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#56665F]">
              Belum ada data pinjaman bebas.
            </p>
          ) : (
            rows.map(({ loan, bd, dibayarPokok }) => {
              const statusLabel =
                loan.status === 'LUNAS'
                  ? 'Lunas'
                  : loan.status === 'CICILAN'
                    ? 'Cicilan'
                    : 'Belum Lunas';
              const statusClass =
                loan.status === 'LUNAS'
                  ? 'text-[#15803D]'
                  : loan.status === 'CICILAN'
                    ? 'text-[#B45309]'
                    : 'text-[#B91C1C]';

              const firstDue = addMonthsISO(loan.tanggalPinjam, 6);
              const est = calculatePeriodInterest(loan.sisaPokok, loan.sukuBungaPersen);
              const showZeroHint = loan.status !== 'LUNAS' && bd.totalBungaBelumBayar === 0;

              return (
                <div key={loan.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[#17231E] leading-snug">
                        {loan.anggotaNama}
                      </p>
                      <p className="font-mono text-[10px] text-[#73837C] mt-0.5 truncate">
                        {loan.kodePinjaman} · {formatTanggal(loan.tanggalPinjam)}
                        {loan.isDemo ? ' · contoh' : ''}
                      </p>
                    </div>
                    <span className={`text-[10px] font-bold whitespace-nowrap shrink-0 ${statusClass}`}>
                      {statusLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F6F8F5] px-3 py-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="text-[#6B7A73] text-[10px]">Pinjaman / Dibayar</p>
                      <p className="font-mono font-medium text-[#17231E] tabular-nums truncate">
                        {formatRupiah(loan.pokokAwal)}
                      </p>
                      <p className="font-mono text-[10px] text-[#15803D] tabular-nums truncate">
                        Dibayar {formatRupiah(dibayarPokok)}
                      </p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[#6B7A73] text-[10px]">Sisa Pokok</p>
                      <p className="font-mono font-bold text-[#0E3B2E] tabular-nums truncate">
                        {formatRupiah(loan.sisaPokok)}
                      </p>
                      <p
                        className={`font-mono text-[10px] tabular-nums truncate ${
                          bd.totalBungaBelumBayar > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#6B7A73]'
                        }`}
                      >
                        Bunga {formatRupiah(bd.totalBungaBelumBayar)}
                      </p>
                    </div>
                  </div>

                  {showZeroHint && (
                    <p className={`text-[10px] ${firstDue && firstDue > getTodayISO() ? 'text-[#73837C]' : 'text-[#B45309]'}`}>
                      {firstDue && firstDue > getTodayISO()
                        ? `Bunga mulai ditagih ${formatTanggal(firstDue)}`
                        : `Est. bunga ${formatRupiah(est)} (belum ditagih)`}
                    </p>
                  )}

                  {isAdmin && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {loan.status === 'LUNAS' ? (
                        <span className="text-[11px] text-[#73837C] flex-1">
                          Lunas {formatTanggal(loan.tanggalLunas)}
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenPayment(loan, 'BEBAS', 'BAYAR_BUNGA')}
                            className="flex-1 py-1.5 text-[11px] font-semibold bg-[#0E3B2E] text-white rounded-lg cursor-pointer"
                          >
                            Bunga
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPayment(loan, 'BEBAS', 'BAYAR_POKOK')}
                            className="flex-1 py-1.5 text-[11px] font-medium border border-[#CFD8D0] text-[#17231E] rounded-lg cursor-pointer"
                          >
                            Pokok
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPayment(loan, 'BEBAS', 'PELUNASAN')}
                            className="flex-1 py-1.5 text-[11px] font-medium border border-[#D4C290] text-[#7E601D] bg-[#FBF9F2] rounded-lg cursor-pointer"
                          >
                            Lunas
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(loan)}
                        className="w-8 h-8 flex items-center justify-center text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] rounded-lg cursor-pointer shrink-0"
                        aria-label="Hapus pinjaman bebas"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
          {rows.length > 0 && (
            <div className="bg-[#EEF5F1] px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold text-[#0E3B2E]">
              <span>TOTAL{yearFilter !== 'ALL' ? ` ${yearFilter}` : ''}</span>
              <div className="text-right font-mono tabular-nums">
                <div>Sisa {formatRupiah(tableTotals.sisaPokok)}</div>
                <div className="text-[10px] font-semibold text-[#56665F]">
                  Pokok {formatRupiah(tableTotals.pokokAwal)} · Bunga {formatRupiah(tableTotals.tunggakanBunga)}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                <th className="px-4 py-3 font-medium">Kode / Peminjam</th>
                <th className="px-4 py-3 font-medium">Tgl. Pinjam</th>
                <th className="px-4 py-3 font-medium">Jatuh Tempo</th>
                <th className="px-4 py-3 font-medium text-right">Jumlah Pinjaman</th>
                <th className="px-4 py-3 font-medium text-right">Pokok Dibayar</th>
                <th className="px-4 py-3 font-medium text-right">Sisa Pokok</th>
                <th className="px-4 py-3 font-medium text-right">Tunggakan Bunga</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {isAdmin && <th className="px-4 py-3 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-sm text-[#56665F]">
                    Belum ada data pinjaman bebas.
                  </td>
                </tr>
              ) : (
                rows.map(({ loan, bd, dibayarPokok }) => {
                  const statusLabel =
                    loan.status === 'LUNAS'
                      ? '🟢 LUNAS'
                      : loan.status === 'CICILAN'
                        ? '🟡 CICILAN'
                        : '🔴 BELUM LUNAS';
                  const statusClass =
                    loan.status === 'LUNAS'
                      ? 'text-[#15803D]'
                      : loan.status === 'CICILAN'
                        ? 'text-[#B45309]'
                        : 'text-[#B91C1C]';

                  return (
                    <tr key={loan.id} className="hover:bg-[#FAFBFA]">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-[#17231E] text-xs">{loan.anggotaNama}</p>
                        <p className="font-mono text-[11px] text-[#73837C]">
                          {loan.kodePinjaman} · {loan.sukuBungaPersen}%/6 bln
                          {loan.isDemo ? ' · contoh' : ''}
                        </p>
                        {loan.keterangan && (
                          <p className="text-[11px] text-[#6B7A73] truncate max-w-[200px]">
                            {loan.keterangan}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                        {formatTanggal(loan.tanggalPinjam)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                        {formatTanggal(loan.jatuhTempo)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#17231E] tabular-nums whitespace-nowrap">
                        {formatRupiah(loan.pokokAwal)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#15803D] tabular-nums whitespace-nowrap">
                        {formatRupiah(dibayarPokok)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#17231E] tabular-nums whitespace-nowrap">
                        {formatRupiah(loan.sisaPokok)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span
                          className={
                            bd.totalBungaBelumBayar > 0
                              ? 'text-[#B91C1C] font-semibold'
                              : 'text-[#56665F]'
                          }
                        >
                          {formatRupiah(bd.totalBungaBelumBayar)}
                        </span>
                        {loan.status !== 'LUNAS' && bd.totalBungaBelumBayar === 0 && (() => {
                          const firstDue = addMonthsISO(loan.tanggalPinjam, 6);
                          const est = calculatePeriodInterest(loan.sisaPokok, loan.sukuBungaPersen);
                          if (firstDue && firstDue > getTodayISO()) {
                            return (
                              <p className="font-sans text-[10px] text-[#73837C] mt-0.5">
                                Mulai {formatTanggal(firstDue)}
                              </p>
                            );
                          }
                          return (
                            <p className="font-sans text-[10px] text-[#B45309] mt-0.5">
                              Est. {formatRupiah(est)} (belum ditagih)
                            </p>
                          );
                        })()}
                      </td>
                      <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${statusClass}`}>
                        {statusLabel}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {loan.status === 'LUNAS' ? (
                              <span className="text-[11px] text-[#73837C] mr-1">
                                Lunas {formatTanggal(loan.tanggalLunas)}
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, 'BEBAS', 'BAYAR_BUNGA')}
                                  className="px-2.5 py-1 text-xs font-semibold bg-[#0E3B2E] text-white rounded hover:bg-[#14503F] cursor-pointer"
                                >
                                  Bunga
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, 'BEBAS', 'BAYAR_POKOK')}
                                  className="px-2 py-1 text-xs font-medium border border-[#CFD8D0] text-[#17231E] rounded hover:bg-[#EEF2ED] cursor-pointer"
                                >
                                  Pokok
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenPayment(loan, 'BEBAS', 'PELUNASAN')}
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
                              title="Hapus pinjaman bebas"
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
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-[#EEF5F1] border-t border-[#D4E0D8] text-xs font-bold text-[#0E3B2E]">
                  <td colSpan={3} className="px-4 py-3 text-right">
                    TOTAL PINJAMAN BEBAS{yearFilter !== 'ALL' ? ` TAHUN ${yearFilter}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#17231E]">
                    {formatRupiah(tableTotals.pokokAwal)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#15803D]">
                    {formatRupiah(tableTotals.dibayarPokok)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#0E3B2E]">
                    {formatRupiah(tableTotals.sisaPokok)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#B91C1C]">
                    {formatRupiah(tableTotals.tunggakanBunga)}
                  </td>
                  <td colSpan={isAdmin ? 2 : 1} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Add Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">Tambah Pinjaman Bebas</h3>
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
                  Nama Peminjam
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
                    Jumlah Pinjaman (Rp)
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
                <span className="text-[#56665F]">Bunga per 6 bulan:</span>
                <strong className="font-mono text-[#0E3B2E] tabular-nums">
                  {formatRupiah(
                    calculatePeriodInterest(parseNonNegativeInt(pokokAwal), Number(sukuBunga) || 15),
                  )}
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">
                    Tanggal Pinjaman
                  </label>
                  <input
                    type="date"
                    required
                    value={tanggalPinjam}
                    onChange={(e) => setTanggalPinjam(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">
                    Jatuh Tempo (Opsional)
                  </label>
                  <input
                    type="date"
                    value={jatuhTempo}
                    onChange={(e) => setJatuhTempo(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Keterangan
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Tujuan atau kesepakatan keluarga"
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
        title="Hapus Pinjaman Bebas?"
        description={`Pinjaman ${deleteTarget?.kodePinjaman} milik ${deleteTarget?.anggotaNama} beserta seluruh tagihan bunga terkait akan dihapus permanen.`}
        confirmLabel="Ya, Hapus"
        busy={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
