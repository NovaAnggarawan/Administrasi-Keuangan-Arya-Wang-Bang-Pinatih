import { useMemo, useState } from 'react';
import { Ban, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  AppDataState,
  KATEGORI_KAS_KELUAR_LABEL,
  KasKeluar,
  KategoriKasKeluar,
} from '../../types';
import {
  cancelKasKeluar,
  deleteKasKeluarPermanent,
  saveKasKeluar,
} from '../../services/firestoreService';
import { ConfirmDialog } from '../ConfirmDialog';
import { formatRupiah, formatTanggal, getTodayISO, parseNonNegativeInt } from '../../utils/format';

interface KasKeluarViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function KasKeluarView({ data, isAdmin, onNotify }: KasKeluarViewProps) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [katFilter, setKatFilter] = useState<'ALL' | KategoriKasKeluar>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KasKeluar | null>(null);
  const [cancelTarget, setCancelTarget] = useState<KasKeluar | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KasKeluar | null>(null);
  const [busy, setBusy] = useState(false);

  const [tanggal, setTanggal] = useState(getTodayISO());
  const [kategori, setKategori] = useState<KategoriKasKeluar>('UPACARA_ADAT');
  const [keperluan, setKeperluan] = useState('');
  const [jumlah, setJumlah] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [buktiRef, setBuktiRef] = useState('');

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const k of data.kasKeluar) {
      if (k.tanggal && k.tanggal.length >= 4) set.add(k.tanggal.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data.kasKeluar]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.kasKeluar]
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
      .filter((k) => (yearFilter === 'ALL' ? true : k.tanggal.startsWith(yearFilter)))
      .filter((k) => (katFilter === 'ALL' ? true : k.kategori === katFilter))
      .filter(
        (k) =>
          !q ||
          k.keperluan.toLowerCase().includes(q) ||
          k.keterangan.toLowerCase().includes(q) ||
          k.buktiRef.toLowerCase().includes(q),
      );
  }, [data.kasKeluar, yearFilter, katFilter, search]);

  const totalKeluar = useMemo(
    () =>
      data.kasKeluar
        .filter(
          (k) => !k.dibatalkan && (yearFilter === 'ALL' ? true : k.tanggal.startsWith(yearFilter)),
        )
        .reduce((a, b) => a + b.jumlah, 0),
    [data.kasKeluar, yearFilter],
  );

  const filteredActiveTotal = useMemo(
    () => rows.filter((k) => !k.dibatalkan).reduce((a, b) => a + b.jumlah, 0),
    [rows],
  );

  const openAdd = () => {
    setEditing(null);
    setTanggal(getTodayISO());
    setKategori('UPACARA_ADAT');
    setKeperluan('');
    setJumlah('');
    setKeterangan('');
    setBuktiRef('');
    setModalOpen(true);
  };

  const openEdit = (k: KasKeluar) => {
    setEditing(k);
    setTanggal(k.tanggal);
    setKategori(k.kategori);
    setKeperluan(k.keperluan);
    setJumlah(String(k.jumlah));
    setKeterangan(k.keterangan);
    setBuktiRef(k.buktiRef);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNonNegativeInt(jumlah);
    if (amt <= 0) {
      onNotify('Jumlah pengeluaran harus lebih dari Rp0.', 'error');
      return;
    }
    setBusy(true);
    try {
      await saveKasKeluar({
        id: editing?.id,
        tanggal,
        kategori,
        keperluan,
        jumlah: amt,
        keterangan,
        buktiRef,
      });
      setModalOpen(false);
      onNotify(
        editing ? 'Pengeluaran berhasil diperbarui.' : 'Pengeluaran baru berhasil dicatat.',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteKasKeluarPermanent(deleteTarget);
      onNotify('Transaksi kas keluar berhasil dihapus permanen.');
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus kas keluar.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await cancelKasKeluar(cancelTarget);
      onNotify('Transaksi kas keluar berhasil dibatalkan dan saldo kas diperbarui.');
      setCancelTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membatalkan pengeluaran.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <p className="text-[11px] sm:text-xs text-[#56665F]">
            Total Pengeluaran Aktif{yearFilter !== 'ALL' ? ` (Tahun ${yearFilter})` : ''}
          </p>
          <p className="mt-0.5 font-mono text-xl sm:text-2xl font-semibold text-[#B91C1C] tabular-nums">
            {formatRupiah(totalKeluar)}
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Kas Keluar
          </button>
        )}
      </div>

      <div className="grid grid-cols-12 sm:flex sm:flex-wrap items-center gap-2">
        <div className="col-span-12 sm:col-span-auto relative sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
          <Search className="w-4 h-4 text-[#73837C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari keperluan atau nomor bukti..."
            className="w-full pl-10 pr-4 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-sm"
          />
        </div>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          aria-label="Filter tahun kas keluar"
          className="col-span-5 sm:col-span-auto px-2.5 sm:px-3 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-xs sm:text-sm font-medium"
        >
          <option value="ALL">Semua Thn</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              Tahun {y}
            </option>
          ))}
        </select>
        <select
          value={katFilter}
          onChange={(e) => setKatFilter(e.target.value as 'ALL' | KategoriKasKeluar)}
          className="col-span-7 sm:col-span-auto px-2.5 sm:px-3 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-xs sm:text-sm"
        >
          <option value="ALL">Semua Kategori</option>
          {(Object.keys(KATEGORI_KAS_KELUAR_LABEL) as KategoriKasKeluar[]).map((k) => (
            <option key={k} value={k}>
              {KATEGORI_KAS_KELUAR_LABEL[k]}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[#EEF1ED]">
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#56665F]">
              Belum ada catatan kas keluar.
            </p>
          ) : (
            rows.map((k) => (
              <div
                key={k.id}
                className={`p-3.5 space-y-2 ${k.dibatalkan ? 'opacity-50 line-through' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-[#17231E] leading-snug">
                      {k.keperluan}
                      {k.isDemo && <span className="ml-1 text-[10px] text-[#967326]">(contoh)</span>}
                    </p>
                    <p className="text-[11px] text-[#6B7A73] mt-0.5 truncate">
                      {formatTanggal(k.tanggal)} · {KATEGORI_KAS_KELUAR_LABEL[k.kategori]}
                      {k.buktiRef ? ` · ${k.buktiRef}` : ''}
                    </p>
                    {k.keterangan && (
                      <p className="text-[11px] text-[#56665F] mt-0.5 line-clamp-2 leading-snug">
                        {k.keterangan}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-[13px] font-bold text-[#B91C1C] tabular-nums whitespace-nowrap shrink-0">
                    {formatRupiah(k.jumlah)}
                  </span>
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    {!k.dibatalkan ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(k)}
                          className="w-8 h-8 flex items-center justify-center text-[#56665F] border border-[#E0E5DF] rounded-lg cursor-pointer"
                          aria-label="Edit pengeluaran"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTarget(k)}
                          className="px-2.5 py-1 text-[11px] font-medium text-[#B45309] border border-[#FDE68A] bg-[#FFFBEB] rounded-lg cursor-pointer"
                        >
                          Batalkan
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] text-[#B91C1C] mr-1">Dibatalkan</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(k)}
                      className="w-8 h-8 flex items-center justify-center text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] rounded-lg cursor-pointer"
                      aria-label="Hapus permanen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
          {rows.length > 0 && (
            <div className="bg-[#EEF5F1] px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold text-[#0E3B2E]">
              <span>TOTAL{yearFilter !== 'ALL' ? ` ${yearFilter}` : ''}</span>
              <span className="font-mono text-[#B91C1C] tabular-nums whitespace-nowrap">
                {formatRupiah(filteredActiveTotal)}
              </span>
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                <th className="px-5 py-3 font-medium">Tanggal</th>
                <th className="px-4 py-3 font-medium">Kategori</th>
                <th className="px-4 py-3 font-medium">Keperluan</th>
                <th className="px-4 py-3 font-medium">Bukti</th>
                <th className="px-4 py-3 font-medium">Keterangan</th>
                <th className="px-4 py-3 font-medium text-right">Jumlah</th>
                {isAdmin && <th className="px-5 py-3 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[#56665F]">
                    Belum ada catatan kas keluar.
                  </td>
                </tr>
              ) : (
                rows.map((k) => (
                  <tr
                    key={k.id}
                    className={`hover:bg-[#FAFBFA] ${k.dibatalkan ? 'opacity-50 line-through' : ''}`}
                  >
                    <td className="px-5 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                      {formatTanggal(k.tanggal)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap">
                      {KATEGORI_KAS_KELUAR_LABEL[k.kategori]}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#17231E]">
                      {k.keperluan}
                      {k.isDemo && <span className="ml-1.5 text-[11px] text-[#967326]">(contoh)</span>}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-[#56665F] whitespace-nowrap">
                      {k.buktiRef || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] max-w-xs truncate">
                      {k.keterangan || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#B91C1C] tabular-nums whitespace-nowrap">
                      {formatRupiah(k.jumlah)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!k.dibatalkan ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(k)}
                                className="p-1.5 text-[#56665F] hover:text-[#0E3B2E] rounded hover:bg-[#EDF2EC] cursor-pointer"
                                title="Edit pengeluaran"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelTarget(k)}
                                className="p-1.5 text-[#56665F] hover:text-[#B45309] rounded hover:bg-[#FFFBEB] cursor-pointer"
                                title="Batalkan pengeluaran"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] text-[#B91C1C] mr-1">Batal</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(k)}
                            className="p-1.5 text-[#56665F] hover:text-[#B91C1C] rounded hover:bg-[#FEF2F2] cursor-pointer"
                            title="Hapus permanen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-[#EEF5F1] border-t border-[#D4E0D8] text-xs font-bold text-[#0E3B2E]">
                  <td colSpan={5} className="px-4 py-3 text-right">
                    TOTAL KAS KELUAR{yearFilter !== 'ALL' ? ` TAHUN ${yearFilter}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B91C1C] whitespace-nowrap">
                    {formatRupiah(filteredActiveTotal)}
                  </td>
                  {isAdmin && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">
                {editing ? 'Edit Kas Keluar' : 'Tambah Kas Keluar'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">Kategori</label>
                  <select
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value as KategoriKasKeluar)}
                    className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white"
                  >
                    {(Object.keys(KATEGORI_KAS_KELUAR_LABEL) as KategoriKasKeluar[]).map((k) => (
                      <option key={k} value={k}>
                        {KATEGORI_KAS_KELUAR_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">Keperluan</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={keperluan}
                  onChange={(e) => setKeperluan(e.target.value)}
                  placeholder="Contoh: Banten Pujawali / Santunan Suka Duka"
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">
                    Jumlah Uang (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={jumlah}
                    onChange={(e) => setJumlah(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1">
                    No. Bukti / Kwitansi
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={buktiRef}
                    onChange={(e) => setBuktiRef(e.target.value)}
                    placeholder="Opsional (mis. KWT-004)"
                    className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono"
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
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm"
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
                  {busy ? 'Menyimpan...' : 'Simpan Pengeluaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Batalkan Pengeluaran?"
        description={`Pengeluaran "${cancelTarget?.keperluan}" sebesar ${formatRupiah(cancelTarget?.jumlah || 0)} akan ditandai dibatalkan sehingga saldo kas otomatis dikoreksi.`}
        confirmLabel="Ya, Batalkan"
        busy={busy}
        onConfirm={handleCancel}
        onClose={() => setCancelTarget(null)}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Permanen Kas Keluar?"
        description={`Pengeluaran "${deleteTarget?.keperluan}" sebesar ${formatRupiah(deleteTarget?.jumlah || 0)} akan dihapus permanen dari pembukuan.`}
        confirmLabel="Ya, Hapus Permanen"
        busy={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
