import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Calendar, Plus, Users, Wallet } from 'lucide-react';
import { AppDataState, MenuId } from '../../types';
import { buildMonthlyCashflowSeries, computeDashboardMetrics } from '../../utils/finance';
import { formatRupiah, formatTanggal, monthLabel } from '../../utils/format';

interface DashboardViewProps {
  data: AppDataState;
  isAdmin: boolean;
  onNavigate: (menu: MenuId) => void;
  onLoadDemo: () => void;
  loadingDemo: boolean;
}

export function DashboardView({
  data,
  isAdmin,
  onNavigate,
  onLoadDemo,
  loadingDemo,
}: DashboardViewProps) {
  const m = computeDashboardMetrics({
    saldoAwal: data.pengaturan.saldoAwal,
    anggota: data.anggota,
    pinjamanWajib: data.pinjamanWajib,
    pinjamanBebas: data.pinjamanBebas,
    periode: data.periode,
    tagihan: data.tagihan,
    kasMasuk: data.kasMasuk,
    kasKeluar: data.kasKeluar,
  });

  const series = buildMonthlyCashflowSeries(data.kasMasuk, data.kasKeluar).map((s) => ({
    ...s,
    label: monthLabel(s.bulan),
  }));

  const isEmpty =
    data.anggota.length === 0 &&
    data.pinjamanWajib.length === 0 &&
    data.pinjamanBebas.length === 0 &&
    data.kasMasuk.length === 0 &&
    data.kasKeluar.length === 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header row with focal cash balance */}
      <div className="bg-[#0E3B2E] text-white rounded-2xl sm:rounded-xl p-4 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-6 shadow-xs">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs text-[#E5CD8A] tracking-wide truncate">
            {data.pengaturan.subjudul}
            {m.activePeriod ? ` · ${m.activePeriod.namaPeriode}` : ''}
          </p>
          <p className="mt-1.5 sm:mt-2 text-[11px] sm:text-xs text-white/70">Total Saldo Kas Saat Ini</p>
          <p className="mt-0.5 sm:mt-1 font-mono text-[26px] leading-tight sm:text-4xl font-semibold tracking-tight tabular-nums">
            {formatRupiah(m.saldoKasSaatIni)}
          </p>
          <p className="mt-2 text-[11px] sm:text-xs text-white/75 tabular-nums leading-snug">
            Awal {formatRupiah(m.saldoAwal)} · Masuk {formatRupiah(m.totalKasMasuk)} · Keluar{' '}
            {formatRupiah(m.totalKasKeluar)}
          </p>
        </div>

        {/* Mobile quick-action bar */}
        <div
          className={`grid sm:hidden gap-2 pt-3 border-t border-white/12 ${
            isAdmin ? 'grid-cols-3' : 'grid-cols-1'
          }`}
        >
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('pinjaman_wajib')}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-[#C8A24A] text-[#09261E] text-[11px] font-semibold active:opacity-90 cursor-pointer"
              >
                <Wallet className="w-4 h-4" />
                <span className="leading-none">Bayar</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('periode')}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-white/12 text-white text-[11px] font-medium active:bg-white/20 cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-[#E5CD8A]" />
                <span className="leading-none">Bunga</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-white/12 text-white text-[11px] font-medium active:bg-white/20 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4 text-[#E5CD8A]" />
            <span className="leading-none">Laporan</span>
          </button>
        </div>

        {/* Desktop actions */}
        <div className="hidden sm:flex flex-wrap items-center gap-2.5 shrink-0">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('pinjaman_wajib')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C8A24A] text-[#09261E] text-xs font-semibold hover:bg-[#D7B668] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Wallet className="w-4 h-4" />
                Catat Pembayaran
              </button>
              <button
                type="button"
                onClick={() => onNavigate('periode')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 text-white border border-white/20 text-xs font-medium hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Calendar className="w-4 h-4" />
                Kelola Periode
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 text-white border border-white/20 text-xs font-medium hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap"
          >
            Laporan Keuangan
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Empty state prompt with optional removable demo data */}
      {isEmpty && (
        <div className="bg-white border border-[#E0E5DF] rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="font-display text-2xl font-bold text-[#0E3B2E]">
              Pembukuan Masih Kosong
            </h3>
            <p className="mt-1 text-sm text-[#56665F] max-w-2xl">
              Mulailah dengan menambahkan data anggota keluarga dan pinjaman aktif, atau muat data
              demonstrasi untuk melihat alur perhitungan bunga 15% dan laporan otomatis. Data
              demonstrasi dapat dihapus kapan saja.
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('anggota')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Tambah Anggota
              </button>
              <button
                type="button"
                onClick={onLoadDemo}
                disabled={loadingDemo}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#CFD8D0] text-[#17231E] text-xs font-semibold hover:bg-[#F2F5F1] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {loadingDemo ? 'Memuat...' : 'Muat Data Demonstrasi'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Primary KPI Grid (2-col compact on phone, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard
          label="Pinjaman Wajib Aktif"
          value={formatRupiah(m.totalPokokWajibAktif)}
          sub={`Awal ${formatRupiah(m.totalPokokWajibAwal)}`}
        />
        <StatCard
          label="Pinjaman Bebas Aktif"
          value={formatRupiah(m.totalPokokBebasAktif)}
          sub={`Awal ${formatRupiah(m.totalPokokBebasAwal)}`}
        />
        <StatCard
          label="Total Bunga Diterima"
          value={formatRupiah(m.totalBungaDiterima)}
          sub={`Wajib ${formatRupiah(m.totalBungaWajibDiterima)} · Bebas ${formatRupiah(m.totalBungaBebasDiterima)}`}
          accent="gold"
        />
        <StatCard
          label="Belum Lunas"
          value={formatRupiah(m.totalPinjamanBelumLunas)}
          sub={`Tunggakan ${formatRupiah(m.totalTunggakanBunga)}`}
          accent={m.totalTunggakanBunga > 0 ? 'crimson' : undefined}
        />
        <StatCard
          label="Pemasukan Kas"
          value={formatRupiah(m.totalKasMasuk)}
          sub={`Pokok kembali ${formatRupiah(m.totalPokokDikembalikan)}`}
          accent="emerald"
        />
        <StatCard
          label="Pengeluaran Kas"
          value={formatRupiah(m.totalKasKeluar)}
          sub="Adat, sosial & operasional"
        />
        <StatCard
          label="Sudah Bayar"
          value={`${m.jumlahAnggotaSudahBayar} org`}
          sub={`Dari ${m.jumlahAnggotaAktif} anggota aktif`}
          accent="emerald"
        />
        <StatCard
          label="Belum Bayar"
          value={`${m.jumlahAnggotaBelumBayar} org`}
          sub={
            m.jumlahAnggotaCicilan > 0
              ? `${m.jumlahAnggotaCicilan} cicilan sebagian`
              : 'Tidak ada cicilan'
          }
          accent={m.jumlahAnggotaBelumBayar > 0 ? 'crimson' : undefined}
        />
      </div>

      {/* Chart + Period & Rules summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 mb-4 sm:mb-5">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-[#17231E]">
                Arus Kas Masuk dan Kas Keluar
              </h3>
              <p className="text-[11px] sm:text-xs text-[#56665F]">
                Rekapitulasi bulanan berdasarkan transaksi aktif
              </p>
            </div>
          </div>

          {series.length === 0 ? (
            <div className="flex-1 min-h-[200px] sm:min-h-[260px] flex items-center justify-center text-xs sm:text-sm text-[#56665F] text-center px-4 border border-dashed border-[#D8DFD7] rounded-lg">
              Grafik akan tampil otomatis setelah ada transaksi kas masuk atau kas keluar.
            </div>
          ) : (
            <div className="w-full h-[210px] sm:h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ top: 8, right: 12, left: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8ECE7" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#56665F' }}
                    axisLine={{ stroke: '#E0E5DF' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#56665F' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(v / 1000)}rb`}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatRupiah(Number(val) || 0)}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E0E5DF',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="masuk"
                    name="Kas Masuk"
                    fill="#0E3B2E"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="bunga"
                    name="Pendapatan Bunga"
                    fill="#C8A24A"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="keluar"
                    name="Kas Keluar"
                    fill="#B91C1C"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5 sm:gap-6">
          <div>
            <h3 className="text-base font-semibold text-[#17231E]">
              Kondisi Keuangan Keluarga
            </h3>
            <p className="text-xs text-[#56665F] mt-1">
              Jadwal Rahina Anggarkasih Julungwangi &amp; prinsip bunga
            </p>

            <div className="mt-5 divide-y divide-[#EEF1ED] text-sm">
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-[#56665F]">Rahina Berikutnya</span>
                <span className="font-medium text-[#17231E] text-right">
                  {data.pengaturan.nextRahinaDate
                    ? formatTanggal(data.pengaturan.nextRahinaDate)
                    : 'Belum diatur'}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-[#56665F]">Suku Bunga Tetap</span>
                <span className="font-mono font-semibold text-[#0E3B2E] tabular-nums">
                  {data.pengaturan.sukuBungaDefault}% / 6 bln
                </span>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-[#56665F]">Pokok Dikembalikan</span>
                <span className="font-mono font-medium text-[#17231E] tabular-nums">
                  {formatRupiah(m.totalPokokDikembalikan)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-[#56665F]">Tunggakan Bunga</span>
                <span className="font-mono font-semibold text-[#B91C1C] tabular-nums">
                  {formatRupiah(m.totalTunggakanBunga)}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E0E5DF] space-y-2 text-xs text-[#56665F] leading-relaxed">
            <p>
              <strong className="text-[#17231E]">Prinsip Bunga:</strong> 15% dihitung dari{' '}
              <em>sisa pokok pinjaman</em> untuk pinjaman wajib maupun bebas, tanpa bunga berbunga.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('anggota')}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E3B2E] hover:underline cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Lihat Daftar Anggota ({data.anggota.length})
            </button>
          </div>
        </div>
      </div>

      {/* Recent transactions preview */}
      <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E0E5DF] flex items-center justify-between gap-4">
          <h3 className="text-sm sm:text-base font-semibold text-[#17231E]">Aktivitas Terbaru</h3>
          <button
            type="button"
            onClick={() => onNavigate('riwayat')}
            className="text-xs font-semibold text-[#0E3B2E] hover:underline cursor-pointer whitespace-nowrap"
          >
            Semua Riwayat
          </button>
        </div>

        {/* Mobile compact list */}
        <div className="md:hidden divide-y divide-[#EEF1ED]">
          {data.riwayat.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#56665F]">
              Belum ada riwayat transaksi yang tercatat.
            </p>
          ) : (
            data.riwayat.slice(0, 6).map((r) => (
              <div key={r.id} className="px-4 py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#17231E] truncate">
                    {r.jenisAktivitas.replace(/_/g, ' ')}
                  </p>
                  <p className="text-[11px] text-[#56665F] line-clamp-2 mt-0.5 leading-snug">
                    {r.anggotaNama ? `${r.anggotaNama} · ` : ''}
                    {r.keterangan}
                  </p>
                  <p className="text-[10px] text-[#73837C] mt-1 tabular-nums">
                    {formatTanggal(r.tanggal)}
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#0E3B2E] tabular-nums whitespace-nowrap shrink-0">
                  {r.nominal > 0 ? formatRupiah(r.nominal) : '—'}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F6F8F5] text-left text-xs text-[#56665F] border-b border-[#E0E5DF]">
                <th className="px-6 py-3 font-medium">Tanggal</th>
                <th className="px-4 py-3 font-medium">Aktivitas</th>
                <th className="px-4 py-3 font-medium">Keterangan</th>
                <th className="px-6 py-3 font-medium text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {data.riwayat.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-sm text-[#56665F]">
                    Belum ada riwayat transaksi yang tercatat.
                  </td>
                </tr>
              ) : (
                data.riwayat.slice(0, 6).map((r) => (
                  <tr key={r.id} className="hover:bg-[#FAFBFA]">
                    <td className="px-6 py-3 whitespace-nowrap text-xs text-[#56665F] tabular-nums">
                      {formatTanggal(r.tanggal)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-[#17231E]">
                      {r.jenisAktivitas.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56665F] max-w-md truncate">
                      {r.anggotaNama ? `${r.anggotaNama} · ` : ''}
                      {r.keterangan}
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap font-mono text-xs font-medium text-[#17231E] tabular-nums">
                      {r.nominal > 0 ? formatRupiah(r.nominal) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: 'emerald' | 'gold' | 'crimson';
}) {
  const valueClass =
    accent === 'emerald'
      ? 'text-[#15803D]'
      : accent === 'gold'
        ? 'text-[#967326]'
        : accent === 'crimson'
          ? 'text-[#B91C1C]'
          : 'text-[#17231E]';

  return (
    <div className="bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex flex-col justify-between gap-1 sm:gap-2 min-w-0">
      <p className="text-[11px] sm:text-xs font-medium text-[#56665F] leading-snug line-clamp-2">
        {label}
      </p>
      <p className={`font-mono text-[15px] sm:text-xl font-semibold tabular-nums tracking-tight truncate ${valueClass}`}>
        {value}
      </p>
      <p className="text-[10px] sm:text-xs text-[#6B7A73] leading-snug line-clamp-2">{sub}</p>
    </div>
  );
}
