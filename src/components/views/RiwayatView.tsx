import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { AppDataState, RiwayatTransaksi } from '../../types';
import { deleteRiwayatItem } from '../../services/firestoreService';
import { ConfirmDialog } from '../ConfirmDialog';
import { formatRupiah, formatTanggal } from '../../utils/format';

interface RiwayatViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function RiwayatView({ data, isAdmin, onNotify }: RiwayatViewProps) {
  const [search, setSearch] = useState('');
  const [entitasFilter, setEntitasFilter] = useState('ALL');
  const [deleteTarget, setDeleteTarget] = useState<RiwayatTransaksi | null>(null);
  const [busy, setBusy] = useState(false);

  const entitasOptions = useMemo(() => {
    const s = new Set<string>();
    data.riwayat.forEach((r) => s.add(r.entitas));
    return Array.from(s).sort();
  }, [data.riwayat]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.riwayat
      .filter((r) => (entitasFilter === 'ALL' ? true : r.entitas === entitasFilter))
      .filter(
        (r) =>
          !q ||
          r.keterangan.toLowerCase().includes(q) ||
          r.anggotaNama.toLowerCase().includes(q) ||
          r.jenisAktivitas.toLowerCase().includes(q) ||
          r.aktorEmail.toLowerCase().includes(q),
      );
  }, [data.riwayat, entitasFilter, search]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteRiwayatItem(deleteTarget.id);
      onNotify('Catatan riwayat berhasil dihapus.');
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus riwayat.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 sm:flex sm:flex-wrap items-center gap-2">
        <div className="col-span-12 sm:col-span-auto relative sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
          <Search className="w-4 h-4 text-[#73837C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari aktivitas, anggota, keterangan..."
            className="w-full pl-10 pr-4 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-sm"
          />
        </div>
        <select
          value={entitasFilter}
          onChange={(e) => setEntitasFilter(e.target.value)}
          className="col-span-12 sm:col-span-auto px-3 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-xs sm:text-sm"
        >
          <option value="ALL">Semua Aktivitas</option>
          {entitasOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[#EEF1ED]">
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#56665F]">
              Belum ada riwayat aktivitas.
            </p>
          ) : (
            rows.map((r) => (
              <div key={r.id} className="p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#17231E] leading-snug">
                      {r.jenisAktivitas.replace(/_/g, ' ')}
                    </p>
                    <p className="text-[11px] text-[#6B7A73] mt-0.5 tabular-nums truncate">
                      {formatTanggal(r.tanggal)} · {r.entitas.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#0E3B2E] tabular-nums whitespace-nowrap shrink-0">
                    {r.nominal > 0 ? formatRupiah(r.nominal) : '—'}
                  </span>
                </div>
                <p className="text-[11px] text-[#56665F] leading-snug">
                  {r.anggotaNama ? `${r.anggotaNama} · ` : ''}
                  {r.keterangan}
                </p>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] text-[#73837C] truncate">{r.aktorEmail}</span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(r)}
                      className="w-7 h-7 flex items-center justify-center text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] rounded-lg cursor-pointer shrink-0"
                      aria-label="Hapus catatan riwayat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                <th className="px-5 py-3 font-medium">Tanggal</th>
                <th className="px-4 py-3 font-medium">Jenis Aktivitas</th>
                <th className="px-4 py-3 font-medium">Bagian</th>
                <th className="px-4 py-3 font-medium">Anggota</th>
                <th className="px-4 py-3 font-medium">Keterangan</th>
                <th className="px-4 py-3 font-medium text-right">Nominal</th>
                <th className="px-4 py-3 font-medium">Dicatat Oleh</th>
                {isAdmin && <th className="px-5 py-3 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="px-5 py-10 text-center text-sm text-[#56665F]">
                    Belum ada riwayat aktivitas.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#FAFBFA]">
                    <td className="px-5 py-3 text-xs text-[#56665F] whitespace-nowrap tabular-nums">
                      {formatTanggal(r.tanggal)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#17231E] whitespace-nowrap">
                      {r.jenisAktivitas.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap">
                      {r.entitas.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] whitespace-nowrap">
                      {r.anggotaNama || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] max-w-md">{r.keterangan}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#17231E] tabular-nums whitespace-nowrap">
                      {r.nominal > 0 ? formatRupiah(r.nominal) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#73837C] whitespace-nowrap">
                      {r.aktorEmail}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          className="p-1.5 text-[#56665F] hover:text-[#B91C1C] rounded hover:bg-[#FEF2F2] cursor-pointer"
                          title="Hapus catatan riwayat"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Catatan Riwayat?"
        description="Catatan aktivitas ini akan dihapus permanen dari log riwayat."
        confirmLabel="Ya, Hapus"
        busy={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
