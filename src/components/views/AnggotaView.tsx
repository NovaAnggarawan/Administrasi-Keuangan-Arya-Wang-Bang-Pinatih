import { useMemo, useState } from 'react';
import { History, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  Anggota,
  AppDataState,
  STATUS_TAGIHAN_LABEL,
} from '../../types';
import { deleteAnggota, saveAnggota } from '../../services/firestoreService';
import { ConfirmDialog } from '../ConfirmDialog';
import {
  compareMemberCode,
  formatRupiah,
  formatTanggal,
  generateNextMemberNumber,
} from '../../utils/format';

interface AnggotaViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onOpenCombinedPayment: (anggotaId: string, anggotaNama: string) => void;
}

export function AnggotaView({
  data,
  isAdmin,
  onNotify,
  onOpenCombinedPayment,
}: AnggotaViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Anggota | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Anggota | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Anggota | null>(null);
  const [busy, setBusy] = useState(false);

  const [nomorAnggota, setNomorAnggota] = useState('');
  const [nama, setNama] = useState('');
  const [alamatKelompok, setAlamatKelompok] = useState('');
  const [telepon, setTelepon] = useState('');
  const [statusAktif, setStatusAktif] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.anggota]
      .sort((a, b) => compareMemberCode(a.nomorAnggota, b.nomorAnggota, a.nama, b.nama))
      .filter(
        (a) =>
          !q ||
          a.nama.toLowerCase().includes(q) ||
          a.nomorAnggota.toLowerCase().includes(q) ||
          a.alamatKelompok.toLowerCase().includes(q),
      );
  }, [data.anggota, search]);

  const openAdd = () => {
    setEditing(null);
    setNomorAnggota(generateNextMemberNumber(data.anggota.map((a) => a.nomorAnggota)));
    setNama('');
    setAlamatKelompok('');
    setTelepon('');
    setStatusAktif(true);
    setModalOpen(true);
  };

  const openEdit = (a: Anggota) => {
    setEditing(a);
    setNomorAnggota(a.nomorAnggota);
    setNama(a.nama);
    setAlamatKelompok(a.alamatKelompok);
    setTelepon(a.telepon);
    setStatusAktif(a.statusAktif);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) {
      onNotify('Nama anggota wajib diisi.', 'error');
      return;
    }
    setBusy(true);
    try {
      await saveAnggota({
        id: editing?.id,
        nomorAnggota: nomorAnggota || generateNextMemberNumber(data.anggota.map((a) => a.nomorAnggota)),
        nama,
        alamatKelompok,
        telepon,
        statusAktif,
      });
      setModalOpen(false);
      onNotify(editing ? 'Data anggota berhasil diperbarui.' : 'Anggota baru berhasil ditambahkan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data anggota.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteAnggota(deleteTarget);
      onNotify(`Anggota ${deleteTarget.nama} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus anggota.', 'error');
    } finally {
      setBusy(false);
    }
  };

  // Hitung ringkasan pinjaman per anggota
  const memberStats = useMemo(() => {
    const map = new Map<
      string,
      { wajibAktif: number; bebasAktif: number; tunggakanBunga: number; loanCount: number }
    >();
    for (const w of data.pinjamanWajib) {
      if (w.status === 'LUNAS') continue;
      const cur = map.get(w.anggotaId) || { wajibAktif: 0, bebasAktif: 0, tunggakanBunga: 0, loanCount: 0 };
      cur.wajibAktif += w.sisaPokok;
      cur.loanCount++;
      map.set(w.anggotaId, cur);
    }
    for (const b of data.pinjamanBebas) {
      if (b.status === 'LUNAS') continue;
      const cur = map.get(b.anggotaId) || { wajibAktif: 0, bebasAktif: 0, tunggakanBunga: 0, loanCount: 0 };
      cur.bebasAktif += b.sisaPokok;
      cur.loanCount++;
      map.set(b.anggotaId, cur);
    }
    for (const t of data.tagihan) {
      if (t.sisaBunga <= 0) continue;
      const cur = map.get(t.anggotaId) || { wajibAktif: 0, bebasAktif: 0, tunggakanBunga: 0, loanCount: 0 };
      cur.tunggakanBunga += t.sisaBunga;
      map.set(t.anggotaId, cur);
    }
    return map;
  }, [data.pinjamanWajib, data.pinjamanBebas, data.tagihan]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#73837C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, nomor, atau banjar..."
            className="w-full pl-10 pr-4 py-2.5 sm:py-2 bg-white border border-[#D4DCD4] rounded-xl sm:rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
          />
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Anggota
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[#EEF1ED]">
          {filtered.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[#56665F]">
              {data.anggota.length === 0
                ? 'Belum ada data anggota keluarga. Ketuk "Tambah Anggota" untuk memulai.'
                : 'Tidak ada anggota yang sesuai dengan kata kunci pencarian.'}
            </p>
          ) : (
            filtered.map((a) => {
              const st = memberStats.get(a.id) || {
                wajibAktif: 0,
                bebasAktif: 0,
                tunggakanBunga: 0,
                loanCount: 0,
              };
              return (
                <div key={a.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[#17231E] leading-snug">
                        {a.nama}
                        {a.isDemo && (
                          <span className="ml-1.5 text-[10px] text-[#967326]">(contoh)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#6B7A73] mt-0.5 truncate">
                        <span className="font-mono">{a.nomorAnggota}</span>
                        {a.alamatKelompok ? ` · ${a.alamatKelompok}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                        a.statusAktif ? 'text-[#15803D]' : 'text-[#73837C]'
                      }`}
                    >
                      {a.statusAktif ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F6F8F5] px-3 py-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="text-[#6B7A73] text-[10px]">Sisa Pinjaman</p>
                      <p className="font-mono font-semibold text-[#17231E] tabular-nums truncate">
                        {formatRupiah(st.wajibAktif + st.bebasAktif)}
                      </p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[#6B7A73] text-[10px]">Tunggakan Bunga</p>
                      <p
                        className={`font-mono font-semibold tabular-nums truncate ${
                          st.tunggakanBunga > 0 ? 'text-[#B91C1C]' : 'text-[#56665F]'
                        }`}
                      >
                        {formatRupiah(st.tunggakanBunga)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-[#6B7A73] truncate">
                      {a.telepon || '—'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isAdmin && st.loanCount > 1 && (
                        <button
                          type="button"
                          onClick={() => onOpenCombinedPayment(a.id, a.nama)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0E3B2E] border border-[#CFD8D0] rounded-lg active:bg-[#EEF5F1] cursor-pointer whitespace-nowrap"
                        >
                          Bayar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setHistoryTarget(a)}
                        className="w-8 h-8 flex items-center justify-center text-[#56665F] border border-[#E0E5DF] rounded-lg active:bg-[#EDF2EC] cursor-pointer"
                        aria-label="Riwayat anggota"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(a)}
                            className="w-8 h-8 flex items-center justify-center text-[#56665F] border border-[#E0E5DF] rounded-lg active:bg-[#EDF2EC] cursor-pointer"
                            aria-label="Edit anggota"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(a)}
                            className="w-8 h-8 flex items-center justify-center text-[#B91C1C] border border-[#FECACA] bg-[#FEF2F2] rounded-lg cursor-pointer"
                            aria-label="Hapus anggota"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                <th className="px-5 py-3 font-medium">No. Anggota</th>
                <th className="px-4 py-3 font-medium">Nama Lengkap</th>
                <th className="px-4 py-3 font-medium">Alamat / Kelompok</th>
                <th className="px-4 py-3 font-medium">Telepon</th>
                <th className="px-4 py-3 font-medium text-right">Sisa Pinjaman</th>
                <th className="px-4 py-3 font-medium text-right">Tunggakan Bunga</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-[#56665F]">
                    {data.anggota.length === 0
                      ? 'Belum ada data anggota keluarga. Klik "Tambah Anggota" untuk memulai.'
                      : 'Tidak ada anggota yang sesuai dengan kata kunci pencarian.'}
                  </td>
                </tr>
              ) : (
                filtered.map((a) => {
                  const st = memberStats.get(a.id) || {
                    wajibAktif: 0,
                    bebasAktif: 0,
                    tunggakanBunga: 0,
                    loanCount: 0,
                  };
                  return (
                    <tr key={a.id} className="hover:bg-[#FAFBFA]">
                      <td className="px-5 py-3 font-mono text-xs text-[#56665F] whitespace-nowrap">
                        {a.nomorAnggota}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#17231E] whitespace-nowrap">
                        {a.nama}
                        {a.isDemo && (
                          <span className="ml-2 text-[11px] text-[#967326]">(contoh)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56665F]">{a.alamatKelompok || '—'}</td>
                      <td className="px-4 py-3 text-xs font-mono text-[#56665F] whitespace-nowrap">
                        {a.telepon || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#17231E] tabular-nums whitespace-nowrap">
                        {formatRupiah(st.wajibAktif + st.bebasAktif)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className={st.tunggakanBunga > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#56665F]'}>
                          {formatRupiah(st.tunggakanBunga)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {a.statusAktif ? 'Aktif' : 'Nonaktif'}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isAdmin && st.loanCount > 1 && (
                            <button
                              type="button"
                              onClick={() => onOpenCombinedPayment(a.id, a.nama)}
                              className="px-2.5 py-1 text-xs font-medium text-[#0E3B2E] border border-[#CFD8D0] rounded hover:bg-[#EEF5F1] cursor-pointer"
                            >
                              Bayar Gabungan
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setHistoryTarget(a)}
                            className="p-1.5 text-[#56665F] hover:text-[#0E3B2E] rounded hover:bg-[#EDF2EC] cursor-pointer"
                            title="Riwayat anggota"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(a)}
                                className="p-1.5 text-[#56665F] hover:text-[#0E3B2E] rounded hover:bg-[#EDF2EC] cursor-pointer"
                                title="Edit anggota"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(a)}
                                className="p-1.5 text-[#56665F] hover:text-[#B91C1C] rounded hover:bg-[#FEF2F2] cursor-pointer"
                                title="Hapus anggota"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <h3 className="font-display text-xl font-bold">
                {editing ? 'Edit Anggota' : 'Tambah Anggota Keluarga'}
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
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Nomor Anggota (Otomatis)
                </label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={nomorAnggota}
                  onChange={(e) => setNomorAnggota(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: I Gusti Ngurah Made ..."
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Alamat / Kelompok Keluarga
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={alamatKelompok}
                  onChange={(e) => setAlamatKelompok(e.target.value)}
                  placeholder="Contoh: Banjar Tengah, Dadia Kawan"
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1">
                  Nomor Telepon (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={telepon}
                  onChange={(e) => setTelepon(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-[#17231E]">
                <input
                  type="checkbox"
                  checked={statusAktif}
                  onChange={(e) => setStatusAktif(e.target.checked)}
                  className="rounded border-[#CFD8D0] text-[#0E3B2E] focus:ring-[#0E3B2E]"
                />
                Status anggota aktif
              </label>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E0E5DF]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium border border-[#D4DCD4] rounded-lg hover:bg-[#F2F5F1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 text-sm font-medium bg-[#0E3B2E] text-white rounded-lg hover:bg-[#14503F] cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Member History Drawer Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] bg-white border border-[#E0E5DF] rounded-xl shadow-xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0E3B2E] text-white">
              <div>
                <h3 className="font-display text-2xl font-bold">{historyTarget.nama}</h3>
                <p className="text-xs text-[#E5CD8A]">
                  {historyTarget.nomorAnggota} · {historyTarget.alamatKelompok || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-6 text-sm">
              <div>
                <h4 className="text-xs font-semibold text-[#56665F] mb-2">
                  Pinjaman Wajib &amp; Bebas
                </h4>
                <div className="border border-[#E0E5DF] rounded-lg divide-y divide-[#EEF1ED]">
                  {[
                    ...data.pinjamanWajib
                      .filter((p) => p.anggotaId === historyTarget.id)
                      .map((p) => ({ ...p, jenis: 'Wajib', tgl: p.tanggalMulai })),
                    ...data.pinjamanBebas
                      .filter((p) => p.anggotaId === historyTarget.id)
                      .map((p) => ({ ...p, jenis: 'Bebas', tgl: p.tanggalPinjam })),
                  ].length === 0 ? (
                    <p className="p-4 text-xs text-[#56665F]">Belum ada catatan pinjaman.</p>
                  ) : (
                    [
                      ...data.pinjamanWajib
                        .filter((p) => p.anggotaId === historyTarget.id)
                        .map((p) => ({ ...p, jenis: 'Wajib', tgl: p.tanggalMulai })),
                      ...data.pinjamanBebas
                        .filter((p) => p.anggotaId === historyTarget.id)
                        .map((p) => ({ ...p, jenis: 'Bebas', tgl: p.tanggalPinjam })),
                    ].map((loan) => (
                      <div key={loan.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                        <div>
                          <p className="font-semibold text-[#17231E]">
                            {loan.kodePinjaman} ({loan.jenis})
                          </p>
                          <p className="text-[#56665F]">
                            Mulai {formatTanggal(loan.tgl)} · Pokok awal {formatRupiah(loan.pokokAwal)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-[#17231E] tabular-nums">
                            Sisa {formatRupiah(loan.sisaPokok)}
                          </p>
                          <p className="text-[#56665F]">
                            {loan.status}
                            {loan.tanggalLunas ? ` (${formatTanggal(loan.tanggalLunas)})` : ''}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#56665F] mb-2">
                  Riwayat Tagihan Bunga per Periode
                </h4>
                <div className="border border-[#E0E5DF] rounded-lg divide-y divide-[#EEF1ED]">
                  {data.tagihan.filter((t) => t.anggotaId === historyTarget.id).length === 0 ? (
                    <p className="p-4 text-xs text-[#56665F]">Belum ada tagihan bunga.</p>
                  ) : (
                    data.tagihan
                      .filter((t) => t.anggotaId === historyTarget.id)
                      .map((t) => (
                        <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                          <div>
                            <p className="font-medium text-[#17231E]">
                              {t.periodeNama} · {t.kodePinjaman}
                            </p>
                            <p className="text-[#56665F]">
                              Jatuh tempo {formatTanggal(t.tanggalRahina)} ·{' '}
                              {STATUS_TAGIHAN_LABEL[t.status]}
                            </p>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <p className="font-semibold text-[#17231E]">
                              {formatRupiah(t.nominalBunga)}
                            </p>
                            <p className="text-[#56665F]">
                              Dibayar {formatRupiah(t.bungaDibayar)}
                            </p>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#56665F] mb-2">
                  Riwayat Pembayaran Diterima
                </h4>
                <div className="border border-[#E0E5DF] rounded-lg divide-y divide-[#EEF1ED]">
                  {data.kasMasuk.filter((k) => k.anggotaId === historyTarget.id && !k.dibatalkan).length ===
                  0 ? (
                    <p className="p-4 text-xs text-[#56665F]">Belum ada pembayaran tercatat.</p>
                  ) : (
                    data.kasMasuk
                      .filter((k) => k.anggotaId === historyTarget.id && !k.dibatalkan)
                      .map((k) => (
                        <div key={k.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                          <div>
                            <p className="font-medium text-[#17231E]">{k.sumber}</p>
                            <p className="text-[#56665F]">
                              {formatTanggal(k.tanggal)} · {k.keterangan}
                            </p>
                          </div>
                          <span className="font-mono font-semibold text-[#15803D] tabular-nums">
                            {formatRupiah(k.jumlah)}
                          </span>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Anggota Keluarga?"
        description={`Anda yakin ingin menghapus ${deleteTarget?.nama}? Catatan pinjaman dan pembayaran historis tetap tersimpan demi keamanan pembukuan.`}
        confirmLabel="Ya, Hapus"
        busy={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
