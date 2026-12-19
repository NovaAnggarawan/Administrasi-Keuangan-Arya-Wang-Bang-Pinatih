import { useMemo, useState } from 'react';
import { Ban, Plus, Search, Trash2, X } from 'lucide-react';
import {
  AppDataState,
  KATEGORI_KAS_MASUK_LABEL,
  KasMasuk,
  KategoriKasMasuk,
} from '../../types';
import {
  cancelKasMasuk,
  deleteKasMasukPermanent,
  saveKasMasukManual,
} from '../../services/firestoreService';
import { ConfirmDialog } from '../ConfirmDialog';
import { formatRupiah, formatTanggal, getTodayISO, parseNonNegativeInt } from '../../utils/format';

interface KasMasukViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function KasMasukView({ data, isAdmin, onNotify }: KasMasukViewProps) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [katFilter, setKatFilter] = useState<'ALL' | KategoriKasMasuk>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<KasMasuk | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KasMasuk | null>(null);
  const [busy, setBusy] = useState(false);

  const [tanggal, setTanggal] = useState(getTodayISO());
  const [sumber, setSumber] = useState('');
  const [kategori, setKategori] = useState<KategoriKasMasuk>('IURAN');
  const [anggotaId, setAnggotaId] = useState('');
  const [jumlah, setJumlah] = useState('');
  const [keterangan, setKeterangan] = useState('');

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const k of data.kasMasuk) {
      if (k.tanggal && k.tanggal.length >= 4) set.add(k.tanggal.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data.kasMasuk]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.kasMasuk]
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
      .filter((k) => (yearFilter === 'ALL' ? true : k.tanggal.startsWith(yearFilter)))
      .filter((k) => (katFilter === 'ALL' ? true : k.kategori === katFilter))
      .filter(
        (k) =>
          !q ||
          k.sumber.toLowerCase().includes(q) ||
          k.anggotaNama.toLowerCase().includes(q) ||
          k.keterangan.toLowerCase().includes(q),
      );
  }, [data.kasMasuk, yearFilter, katFilter, search]);

  const totals = useMemo(() => {
    const active = data.kasMasuk.filter(
      (k) => !k.dibatalkan && (yearFilter === 'ALL' ? true : k.tanggal.startsWith(yearFilter)),
    );
    const bunga = active
      .filter((k) => k.kategori === 'BUNGA_WAJIB' || k.kategori === 'BUNGA_BEBAS')
      .reduce((a, b) => a + b.jumlah, 0);
    const pokok = active
      .filter((k) => k.kategori === 'POKOK_WAJIB' || k.kategori === 'POKOK_BEBAS')
      .reduce((a, b) => a + b.jumlah, 0);
    const lain = active
      .filter((k) => k.kategori === 'IURAN' || k.kategori === 'LAINNYA')
      .reduce((a, b) => a + b.jumlah, 0);
    return { bunga, pokok, lain, total: bunga + pokok + lain };
  }, [data.kasMasuk, yearFilter]);

  const filteredActiveTotal = useMemo(
    () => rows.filter((k) => !k.dibatalkan).reduce((a, b) => a + b.jumlah, 0),
    [rows],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNonNegativeInt(jumlah);
    if (amt <= 0) {
      onNotify('Jumlah pemasukan harus lebih dari Rp0.', 'error');
      return;
    }
    const member = data.anggota.find((a) => a.id === anggotaId);
    setBusy(true);
    try {
      await saveKasMasukManual({
        tanggal,
        sumber: sumber || KATEGORI_KAS_MASUK_LABEL[kategori],
        kategori,
        anggotaId: member?.id || '',
        anggotaNama: member?.nama || '',
        jumlah: amt,
        keterangan,
      });
      setModalOpen(false);
      onNotify('Pemasukan manual berhasil dicatat.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan kas masuk.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await cancelKasMasuk(cancelTarget, data.kasMasuk);
      onNotify('Transaksi kas masuk berhasil dibatalkan dan saldo kas diperbarui.');
      setCancelTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membatalkan kas masuk.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteKasMasukPermanent(deleteTarget);
      onNotify('Transaksi kas masuk berhasil dihapus permanen.');
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus kas masuk.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Strict separation summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug truncate">
            Kas Masuk{yearFilter !== 'ALL' ? ` (${yearFilter})` : ''}
          </p>
          <p className="mt-1 font-mono text-[15px] sm:text-lg font-semibold text-[#15803D] tabular-nums truncate">
            {formatRupiah(totals.total)}
          </p>
        </div>
        <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug truncate">Pendapatan Bunga</p>
          <p className="mt-1 font-mono text-[15px] sm:text-lg font-semibold text-[#967326] tabular-nums truncate">
            {formatRupiah(totals.bunga)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-[#73837C] truncate">Wajib + Bebas</p>
        </div>
        <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug truncate">Pokok Kembali</p>
          <p className="mt-1 font-mono text-[15px] sm:text-lg font-semibold text-[#0E3B2E] tabular-nums truncate">
            {formatRupiah(totals.pokok)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-[#73837C] truncate">Terpisah dari bunga</p>
        </div>
        <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs text-[#56665F] leading-snug truncate">Iuran &amp; Lainnya</p>
          <p className="mt-1 font-mono text-[15px] sm:text-lg font-semibold text-[#17231E] tabular-nums truncate">
            {formatRupiah(totals.lain)}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="grid grid-cols-12 sm:flex sm:flex-wrap items-center gap-2 flex-1">
          <div className="col-span-12 sm:col-span-auto relative sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
            <Search className="w-4 h-4 text-[#73837C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari sumber, anggota, keterangan..."
              className="w-full pl-10 pr-4 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-sm"
            />
          </div>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter tahun kas masuk"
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
            onChange={(e) => setKatFilter(e.target.value as 'ALL' | KategoriKasMasuk)}
            className="col-span-7 sm:col-span-auto px-2.5 sm:px-3 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-xs sm:text-sm"
          >
            <option value="ALL">Semua Kategori</option>
            {(Object.keys(KATEGORI_KAS_MASUK_LABEL) as KategoriKasMasuk[]).map((k) => (
              <option key={k} value={k}>
                {KATEGORI_KAS_MASUK_LABEL[k]}
              </option>
            ))}
          </select>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setTanggal(getTodayISO());
              setSumber('');
              setKategori('IURAN');
              setAnggotaId('');
              setJumlah('');
              setKeterangan('');
              setModalOpen(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Kas Masuk
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[#EEF1ED]">
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#56665F]">
              Belum ada catatan kas masuk.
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
                      {k.sumber}
                      {k.isDemo && <span className="ml-1 text-[10px] text-[#967326]">(contoh)</span>}
                    </p>
                    <p className="text-[11px] text-[#6B7A73] mt-0.5 truncate">
                      {formatTanggal(k.tanggal)} · {KATEGORI_KAS_MASUK_LABEL[k.kategori]}
                    </p>
                    {(k.anggotaNama || k.keterangan) && (
                      <p className="text-[11px] text-[#56665F] mt-0.5 line-clamp-2 leading-snug">
                        {k.anggotaNama ? `${k.anggotaNama}${k.keterangan ? ' — ' : ''}` : ''}
                        {k.keterangan}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-[13px] font-bold text-[#15803D] tabular-nums whitespace-nowrap shrink-0">
                    {formatRupiah(k.jumlah)}
                  </span>
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    {!k.dibatalkan ? (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(k)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#B45309] border border-[#FDE68A] bg-[#FFFBEB] rounded-lg cursor-pointer"
                      >
                        Batalkan
                      </button>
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
              <span className="font-mono text-[#15803D] tabular-nums whitespace-nowrap">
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
                <th className="px-4 py-3 font-medium">Sumber Pemasukan</th>
                <th className="px-4 py-3 font-medium">Kategori</th>
                <th className="px-4 py-3 font-medium">Anggota</th>
                <th className="px-4 py-3 font-medium">Keterangan</th>
                <th className="px-4 py-3 font-medium text-right">Jumlah</th>
                {isAdmin && <th className="px-5 py-3 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[#56665F]">
                    Belum ada catatan kas masuk.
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
                    <td className="px-4 py-3 text-xs font-medium text-[#17231E]">
                      {k.sumber}
                      {k.isDemo && <span className="ml-1.5 text-[11px] text-[#967326]">(contoh)</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap">
                      {KATEGORI_KAS_MASUK_LABEL[k.kategori]}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap">
                      {k.anggotaNama || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] max-w-xs truncate">
                      {k.keterangan || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#15803D] tabular-nums whitespace-nowrap">
                      {formatRupiah(k.jumlah)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!k.dibatalkan ? (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(k)}
                              className="p-1.5 text-[#56665F] hover:text-[#B45309] rounded hover:bg-[#FFFBEB] cursor-pointer"
                              title="Batalkan transaksi"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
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
                    TOTAL KAS MASUK{yearFilter !== 'ALL' ? ` TAHUN ${yearFilter}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                    {formatRupiah(filteredActiveTotal)}
                  </td>
                  {isAdmin && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Add Manual Income Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">Tambah Kas Masuk Manual</h3>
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
                    onChange={(e) => setKategori(e.target.value as KategoriKasMasuk)}
                    className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white"
                  >
                    <option value="IURAN">Iuran Anggota</option>
                    <option value="LAINNYA">Pemasukan Lainnya</option>
                    <option value="BUNGA_WAJIB">Bunga Pinjaman Wajib</option>
                    <option value="BUNGA_BEBAS">Bunga Pinjaman Bebas</option>
                    <option value="POKOK_WAJIB">Pengembalian Pokok Wajib</option>
                    <option value="POKOK_BEBAS">Pengembalian Pokok Bebas</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Sumber Pemasukan
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={sumber}
                  onChange={(e) => setSumber(e.target.value)}
                  placeholder="Contoh: Iuran Kas Bulanan / Sumbangan"
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Nama Anggota (Opsional)
                </label>
                <select
                  value={anggotaId}
                  onChange={(e) => setAnggotaId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white"
                >
                  <option value="">— Tanpa anggota spesifik —</option>
                  {data.anggota.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nomorAnggota} — {a.nama}
                    </option>
                  ))}
                </select>
              </div>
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
                  {busy ? 'Menyimpan...' : 'Simpan Pemasukan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Batalkan Transaksi Kas Masuk?"
        description={`Transaksi "${cancelTarget?.sumber}" sebesar ${formatRupiah(cancelTarget?.jumlah || 0)} akan ditandai dibatalkan sehingga saldo kas otomatis dikoreksi.`}
        confirmLabel="Ya, Batalkan"
        busy={busy}
        onConfirm={handleCancel}
        onClose={() => setCancelTarget(null)}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Permanen Kas Masuk?"
        description={`Transaksi "${deleteTarget?.sumber}" sebesar ${formatRupiah(deleteTarget?.jumlah || 0)} akan dihapus permanen dari pembukuan.`}
        confirmLabel="Ya, Hapus Permanen"
        busy={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
