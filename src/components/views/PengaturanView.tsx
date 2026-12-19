import { useEffect, useState } from 'react';
import { Database, Save, Shield, Trash2 } from 'lucide-react';
import { AppDataState, UserRole } from '../../types';
import {
  clearDemoData,
  loadDemoData,
  savePengaturan,
  updateUserRole,
} from '../../services/firestoreService';
import { exportToExcel10Sheets } from '../../utils/export';
import { ConfirmDialog } from '../ConfirmDialog';
import { parseNonNegativeInt } from '../../utils/format';

interface PengaturanViewProps {
  data: AppDataState;
  isAdmin: boolean;
  currentUid: string;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function PengaturanView({
  data,
  isAdmin,
  currentUid,
  onNotify,
}: PengaturanViewProps) {
  const [namaOrganisasi, setNamaOrganisasi] = useState(data.pengaturan.namaOrganisasi);
  const [subjudul, setSubjudul] = useState(data.pengaturan.subjudul);
  const [saldoAwal, setSaldoAwal] = useState(String(data.pengaturan.saldoAwal));
  const [sukuBungaDefault, setSukuBungaDefault] = useState(
    String(data.pengaturan.sukuBungaDefault),
  );
  const [nextRahinaDate, setNextRahinaDate] = useState(data.pengaturan.nextRahinaDate);
  const [nextRahinaLabel, setNextRahinaLabel] = useState(data.pengaturan.nextRahinaLabel);
  const [namaKetua, setNamaKetua] = useState(data.pengaturan.namaKetua);
  const [namaBendahara, setNamaBendahara] = useState(data.pengaturan.namaBendahara);
  const [namaMengetahui, setNamaMengetahui] = useState(data.pengaturan.namaMengetahui);
  const [busy, setBusy] = useState(false);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);

  useEffect(() => {
    setNamaOrganisasi(data.pengaturan.namaOrganisasi);
    setSubjudul(data.pengaturan.subjudul);
    setSaldoAwal(String(data.pengaturan.saldoAwal));
    setSukuBungaDefault(String(data.pengaturan.sukuBungaDefault));
    setNextRahinaDate(data.pengaturan.nextRahinaDate);
    setNextRahinaLabel(data.pengaturan.nextRahinaLabel);
    setNamaKetua(data.pengaturan.namaKetua);
    setNamaBendahara(data.pengaturan.namaBendahara);
    setNamaMengetahui(data.pengaturan.namaMengetahui);
  }, [data.pengaturan]);

  const hasDemoData =
    data.anggota.some((a) => a.isDemo) ||
    data.pinjamanWajib.some((p) => p.isDemo) ||
    data.pinjamanBebas.some((p) => p.isDemo) ||
    data.kasMasuk.some((k) => k.isDemo);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBusy(true);
    try {
      await savePengaturan({
        namaOrganisasi,
        subjudul,
        saldoAwal: parseNonNegativeInt(saldoAwal),
        sukuBungaDefault: Number(sukuBungaDefault) || 15,
        nextRahinaDate,
        nextRahinaLabel,
        namaKetua,
        namaBendahara,
        namaMengetahui,
      });
      onNotify('Pengaturan pembukuan berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    try {
      await loadDemoData();
      onNotify('Data demonstrasi berhasil dimuat. Anda dapat menghapusnya kapan saja di menu ini.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat data demonstrasi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setBusy(true);
    try {
      const removed = await clearDemoData();
      setConfirmClearDemo(false);
      onNotify(`${removed} catatan demonstrasi berhasil dihapus.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus data demonstrasi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (uid: string, displayName: string, role: UserRole) => {
    try {
      await updateUserRole(uid, displayName, role);
      onNotify(`Hak akses ${displayName} diubah menjadi ${role}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah hak akses.', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Main Settings Form */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-[#E0E5DF] rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[#E0E5DF]">
          <h3 className="text-base font-semibold text-[#17231E]">
            Identitas Organisasi &amp; Ketentuan Keuangan
          </h3>
          <p className="text-xs text-[#56665F] mt-0.5">
            Digunakan pada kop laporan PDF/cetak, perhitungan saldo awal, dan kalender Rahina
            Anggarkasih Julungwangi.
          </p>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1">
                Nama Organisasi
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                maxLength={140}
                value={namaOrganisasi}
                onChange={(e) => setNamaOrganisasi(e.target.value)}
                className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm disabled:bg-[#F6F8F5]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1">Subjudul</label>
              <input
                type="text"
                disabled={!isAdmin}
                maxLength={180}
                value={subjudul}
                onChange={(e) => setSubjudul(e.target.value)}
                className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm disabled:bg-[#F6F8F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1">
                Saldo Awal Kas (Rp)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                min={0}
                value={saldoAwal}
                onChange={(e) => setSaldoAwal(e.target.value)}
                className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono tabular-nums disabled:bg-[#F6F8F5]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1">
                Suku Bunga Bawaan per 6 Bulan (%)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                min={0}
                max={100}
                step="0.5"
                value={sukuBungaDefault}
                onChange={(e) => setSukuBungaDefault(e.target.value)}
                className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono tabular-nums disabled:bg-[#F6F8F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1">
                Tanggal Rahina Anggarkasih Julungwangi Berikutnya
              </label>
              <input
                type="date"
                disabled={!isAdmin}
                value={nextRahinaDate}
                onChange={(e) => setNextRahinaDate(e.target.value)}
                className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm disabled:bg-[#F6F8F5]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1">
                Keterangan Rahina
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                maxLength={120}
                value={nextRahinaLabel}
                onChange={(e) => setNextRahinaLabel(e.target.value)}
                className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm disabled:bg-[#F6F8F5]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#EEF1ED]">
            <p className="text-xs font-semibold text-[#17231E] mb-3">
              Penandatangan Laporan Resmi (A4 / PDF)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[#56665F] mb-1">Ketua / Pengurus</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={120}
                  value={namaKetua}
                  onChange={(e) => setNamaKetua(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm disabled:bg-[#F6F8F5]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#56665F] mb-1">Bendahara</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={120}
                  value={namaBendahara}
                  onChange={(e) => setNamaBendahara(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm disabled:bg-[#F6F8F5]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#56665F] mb-1">Mengetahui</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={120}
                  value={namaMengetahui}
                  onChange={(e) => setNamaMengetahui(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm disabled:bg-[#F6F8F5]"
                />
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="flex justify-end pt-3 border-t border-[#E0E5DF]">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {busy ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          )}
        </div>
      </form>

      {/* Role Management (Admin Only) */}
      {isAdmin && (
        <div className="bg-white border border-[#E0E5DF] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E0E5DF] flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-[#0E3B2E]" />
            <div>
              <h3 className="text-base font-semibold text-[#17231E]">
                Manajemen Hak Akses Pengguna
              </h3>
              <p className="text-xs text-[#56665F]">
                <strong>ADMIN</strong> (Admin/Bendahara) dapat mengubah transaksi.{' '}
                <strong>PEMBACA</strong> (Pengurus/Pembaca) hanya melihat dashboard dan laporan.
              </p>
            </div>
          </div>
          <div className="divide-y divide-[#EEF1ED]">
            {data.users.length === 0 ? (
              <p className="p-6 text-xs text-[#56665F]">Belum ada pengguna terdaftar.</p>
            ) : (
              data.users.map((u) => (
                <div
                  key={u.uid}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-[#17231E]">
                      {u.displayName}
                      {u.uid === currentUid && (
                        <span className="ml-2 text-xs text-[#967326]">(Anda)</span>
                      )}
                    </p>
                    <p className="text-xs text-[#56665F]">{u.email}</p>
                  </div>
                  <select
                    value={u.role}
                    disabled={u.uid === currentUid}
                    onChange={(e) =>
                      handleRoleChange(u.uid, u.displayName, e.target.value as UserRole)
                    }
                    className="px-3 py-1.5 border border-[#CFD8D0] rounded-lg text-xs font-medium bg-white disabled:opacity-60"
                  >
                    <option value="ADMIN">ADMIN / BENDAHARA</option>
                    <option value="PEMBACA">PENGURUS / PEMBACA</option>
                  </select>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Backup / Google Spreadsheet Export & Demo Data */}
      <div className="bg-white border border-[#E0E5DF] rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-[#0E3B2E] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-semibold text-[#17231E]">
              Cadangan Google Spreadsheet &amp; Data Demonstrasi
            </h3>
            <p className="text-xs text-[#56665F] mt-1 leading-relaxed">
              Seluruh pembukuan tersimpan permanen di database cloud. Anda dapat mengekspor seluruh
              data ke berkas Excel (<strong>.xlsx</strong>) berisi 10 sheet sesuai format Google
              Spreadsheet (<em>Anggota, Pinjaman_Wajib, Pinjaman_Bebas, Periode_Pembayaran,
              Pembayaran, Kas_Masuk, Kas_Keluar, Saldo_Kas, Riwayat_Transaksi, Pengaturan</em>).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => {
              exportToExcel10Sheets(data);
              onNotify('Berkas Excel 10 sheet berhasil diunduh.');
            }}
            className="px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] cursor-pointer"
          >
            Ekspor Excel 10 Sheet
          </button>

          {isAdmin && !hasDemoData && (
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-white border border-[#CFD8D0] text-[#17231E] text-xs font-semibold hover:bg-[#F2F5F1] cursor-pointer disabled:opacity-60"
            >
              Muat Data Demonstrasi
            </button>
          )}

          {isAdmin && hasDemoData && (
            <button
              type="button"
              onClick={() => setConfirmClearDemo(true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold hover:bg-[#FEE2E2] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus Data Demonstrasi
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmClearDemo}
        title="Hapus Seluruh Data Demonstrasi?"
        description="Hanya catatan bertanda demonstrasi (contoh) yang akan dihapus. Seluruh data anggota dan transaksi nyata milik keluarga tidak akan terpengaruh."
        confirmLabel="Ya, Hapus Data Contoh"
        busy={busy}
        onConfirm={handleClearDemo}
        onClose={() => setConfirmClearDemo(false)}
      />
    </div>
  );
}
