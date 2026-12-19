import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import {
  AppDataState,
  KATEGORI_KAS_KELUAR_LABEL,
  KATEGORI_KAS_MASUK_LABEL,
  STATUS_TAGIHAN_LABEL,
} from '../../types';
import { DateRangeFilter, getPeriodLabel, matchesDateFilter } from '../../utils/finance';
import { exportReportPDF, exportToExcel10Sheets } from '../../utils/export';
import { formatRupiah, formatTanggal, formatTanggalPanjang, getTodayISO } from '../../utils/format';

type ReportType =
  | 'KAS_MASUK'
  | 'KAS_KELUAR'
  | 'SALDO_KAS'
  | 'PINJAMAN_WAJIB'
  | 'PINJAMAN_BEBAS'
  | 'PEMBAYARAN_BUNGA'
  | 'TUNGGAKAN'
  | 'REKAPITULASI';

const REPORT_TITLES: Record<ReportType, string> = {
  KAS_MASUK: 'Laporan Kas Masuk',
  KAS_KELUAR: 'Laporan Kas Keluar',
  SALDO_KAS: 'Laporan Saldo Kas',
  PINJAMAN_WAJIB: 'Laporan Pinjaman Wajib',
  PINJAMAN_BEBAS: 'Laporan Pinjaman Bebas',
  PEMBAYARAN_BUNGA: 'Laporan Pembayaran Bunga',
  TUNGGAKAN: 'Laporan Tunggakan Anggota',
  REKAPITULASI: 'Laporan Rekapitulasi Keuangan Keluarga',
};

interface LaporanViewProps {
  data: AppDataState;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function LaporanView({ data, onNotify }: LaporanViewProps) {
  const today = getTodayISO();
  const [reportType, setReportType] = useState<ReportType>('REKAPITULASI');
  const [filter, setFilter] = useState<DateRangeFilter>({
    mode: 'TAHUNAN',
    tanggal: today,
    bulan: today.slice(0, 7),
    tahun: today.slice(0, 4),
    semester: Number(today.slice(5, 7)) <= 6 ? '1' : '2',
    dari: `${today.slice(0, 4)}-01-01`,
    sampai: today,
  });

  const periodLabel = getPeriodLabel(filter);

  const report = useMemo(() => {
    const activeMasuk = data.kasMasuk.filter((k) => !k.dibatalkan);
    const activeKeluar = data.kasKeluar.filter((k) => !k.dibatalkan);

    // Hitung saldo awal periode (saldoAwal pengaturan + transaksi sebelum start)
    const masukSebelum = activeMasuk
      .filter((k) => matchesDateFilter(k.tanggal, filter).beforeStart)
      .reduce((a, b) => a + b.jumlah, 0);
    const keluarSebelum = activeKeluar
      .filter((k) => matchesDateFilter(k.tanggal, filter).beforeStart)
      .reduce((a, b) => a + b.jumlah, 0);
    const saldoAwalPeriode = data.pengaturan.saldoAwal + masukSebelum - keluarSebelum;

    const masukRange = activeMasuk
      .filter((k) => matchesDateFilter(k.tanggal, filter).inRange)
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    const keluarRange = activeKeluar
      .filter((k) => matchesDateFilter(k.tanggal, filter).inRange)
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));

    const totalPemasukan = masukRange.reduce((a, b) => a + b.jumlah, 0);
    const totalPengeluaran = keluarRange.reduce((a, b) => a + b.jumlah, 0);
    const saldoAkhirPeriode = saldoAwalPeriode + totalPemasukan - totalPengeluaran;

    const totalBungaDiterima = masukRange
      .filter((k) => k.kategori === 'BUNGA_WAJIB' || k.kategori === 'BUNGA_BEBAS')
      .reduce((a, b) => a + b.jumlah, 0);
    const totalPokokDikembalikan = masukRange
      .filter((k) => k.kategori === 'POKOK_WAJIB' || k.kategori === 'POKOK_BEBAS')
      .reduce((a, b) => a + b.jumlah, 0);

    let columns: string[] = [];
    let rows: string[][] = [];
    let ringkasanTambahan: Array<{ label: string; value: string }> = [
      { label: 'Pendapatan Bunga', value: formatRupiah(totalBungaDiterima) },
      { label: 'Pengembalian Pokok', value: formatRupiah(totalPokokDikembalikan) },
    ];

    if (reportType === 'KAS_MASUK') {
      columns = ['No', 'Tanggal', 'Sumber', 'Kategori', 'Anggota', 'Jumlah'];
      rows = masukRange.map((k, i) => [
        String(i + 1),
        formatTanggal(k.tanggal),
        k.sumber,
        KATEGORI_KAS_MASUK_LABEL[k.kategori],
        k.anggotaNama || '—',
        formatRupiah(k.jumlah),
      ]);
    } else if (reportType === 'KAS_KELUAR') {
      columns = ['No', 'Tanggal', 'Kategori', 'Keperluan', 'Bukti', 'Jumlah'];
      rows = keluarRange.map((k, i) => [
        String(i + 1),
        formatTanggal(k.tanggal),
        KATEGORI_KAS_KELUAR_LABEL[k.kategori],
        k.keperluan,
        k.buktiRef || '—',
        formatRupiah(k.jumlah),
      ]);
    } else if (reportType === 'SALDO_KAS') {
      const combined = [
        ...masukRange.map((k) => ({
          tgl: k.tanggal,
          uraian: k.sumber,
          ket: KATEGORI_KAS_MASUK_LABEL[k.kategori],
          masuk: k.jumlah,
          keluar: 0,
        })),
        ...keluarRange.map((k) => ({
          tgl: k.tanggal,
          uraian: k.keperluan,
          ket: KATEGORI_KAS_KELUAR_LABEL[k.kategori],
          masuk: 0,
          keluar: k.jumlah,
        })),
      ].sort((a, b) => a.tgl.localeCompare(b.tgl));

      let running = saldoAwalPeriode;
      columns = ['Tanggal', 'Uraian', 'Kategori', 'Masuk', 'Keluar', 'Saldo'];
      rows = combined.map((c) => {
        running += c.masuk - c.keluar;
        return [
          formatTanggal(c.tgl),
          c.uraian,
          c.ket,
          c.masuk > 0 ? formatRupiah(c.masuk) : '—',
          c.keluar > 0 ? formatRupiah(c.keluar) : '—',
          formatRupiah(running),
        ];
      });
    } else if (reportType === 'PINJAMAN_WAJIB') {
      columns = ['No', 'Kode', 'Nama Anggota', 'Pokok Awal', 'Sisa Pokok', 'Status'];
      rows = data.pinjamanWajib.map((p, i) => [
        String(i + 1),
        p.kodePinjaman,
        p.anggotaNama,
        formatRupiah(p.pokokAwal),
        formatRupiah(p.sisaPokok),
        p.status,
      ]);
    } else if (reportType === 'PINJAMAN_BEBAS') {
      columns = ['No', 'Kode', 'Peminjam', 'Pokok Awal', 'Sisa Pokok', 'Jatuh Tempo', 'Status'];
      rows = data.pinjamanBebas.map((p, i) => [
        String(i + 1),
        p.kodePinjaman,
        p.anggotaNama,
        formatRupiah(p.pokokAwal),
        formatRupiah(p.sisaPokok),
        formatTanggal(p.jatuhTempo),
        p.status,
      ]);
    } else if (reportType === 'PEMBAYARAN_BUNGA') {
      const bungaRows = masukRange.filter(
        (k) => k.kategori === 'BUNGA_WAJIB' || k.kategori === 'BUNGA_BEBAS',
      );
      columns = ['No', 'Tanggal', 'Jenis', 'Anggota', 'Sumber', 'Nominal Bunga'];
      rows = bungaRows.map((k, i) => [
        String(i + 1),
        formatTanggal(k.tanggal),
        k.kategori === 'BUNGA_WAJIB' ? 'Wajib' : 'Bebas',
        k.anggotaNama || '—',
        k.sumber,
        formatRupiah(k.jumlah),
      ]);
    } else if (reportType === 'TUNGGAKAN') {
      const tunggakan = data.tagihan
        .filter((t) => t.sisaBunga > 0)
        .sort((a, b) => a.tanggalRahina.localeCompare(b.tanggalRahina));
      const totalT = tunggakan.reduce((a, b) => a + b.sisaBunga, 0);
      ringkasanTambahan = [
        { label: 'Jumlah Tagihan Tertunggak', value: `${tunggakan.length}` },
        { label: 'Total Tunggakan Bunga', value: formatRupiah(totalT) },
      ];
      columns = ['No', 'Anggota', 'Jenis / Kode', 'Periode', 'Jatuh Tempo', 'Sisa Bunga', 'Status'];
      rows = tunggakan.map((t, i) => [
        String(i + 1),
        t.anggotaNama,
        `${t.loanType} · ${t.kodePinjaman}`,
        t.periodeNama,
        formatTanggal(t.tanggalRahina),
        formatRupiah(t.sisaBunga),
        STATUS_TAGIHAN_LABEL[t.status],
      ]);
    } else {
      // REKAPITULASI
      const wajibAktif = data.pinjamanWajib
        .filter((p) => p.status !== 'LUNAS')
        .reduce((a, b) => a + b.sisaPokok, 0);
      const bebasAktif = data.pinjamanBebas
        .filter((p) => p.status !== 'LUNAS')
        .reduce((a, b) => a + b.sisaPokok, 0);
      const tunggakanBunga = data.tagihan.reduce((a, b) => a + b.sisaBunga, 0);
      const bungaWajib = masukRange
        .filter((k) => k.kategori === 'BUNGA_WAJIB')
        .reduce((a, b) => a + b.jumlah, 0);
      const bungaBebas = masukRange
        .filter((k) => k.kategori === 'BUNGA_BEBAS')
        .reduce((a, b) => a + b.jumlah, 0);
      const iuranLain = masukRange
        .filter((k) => k.kategori === 'IURAN' || k.kategori === 'LAINNYA')
        .reduce((a, b) => a + b.jumlah, 0);

      columns = ['Pos Rekapitulasi', 'Nominal'];
      rows = [
        ['Saldo Awal Periode', formatRupiah(saldoAwalPeriode)],
        ['Penerimaan Bunga Pinjaman Wajib', formatRupiah(bungaWajib)],
        ['Penerimaan Bunga Pinjaman Bebas', formatRupiah(bungaBebas)],
        ['Pengembalian Pokok Pinjaman (Dipisahkan dari Bunga)', formatRupiah(totalPokokDikembalikan)],
        ['Iuran & Pemasukan Lainnya', formatRupiah(iuranLain)],
        ['Total Pemasukan Periode', formatRupiah(totalPemasukan)],
        ['Total Pengeluaran Periode', formatRupiah(totalPengeluaran)],
        ['Saldo Akhir Kas', formatRupiah(saldoAkhirPeriode)],
        ['Total Sisa Pokok Pinjaman Wajib Aktif', formatRupiah(wajibAktif)],
        ['Total Sisa Pokok Pinjaman Bebas Aktif', formatRupiah(bebasAktif)],
        ['Total Tunggakan Bunga (Tanpa Bunga Berbunga)', formatRupiah(tunggakanBunga)],
      ];
    }

    return {
      saldoAwalPeriode,
      totalPemasukan,
      totalPengeluaran,
      saldoAkhirPeriode,
      columns,
      rows,
      ringkasanTambahan,
    };
  }, [data, filter, reportType]);

  const handleDownloadPdf = () => {
    exportReportPDF({
      namaOrganisasi: data.pengaturan.namaOrganisasi,
      subjudul: data.pengaturan.subjudul,
      judulLaporan: REPORT_TITLES[reportType],
      periodeLabel: periodLabel,
      saldoAwal: report.saldoAwalPeriode,
      totalPemasukan: report.totalPemasukan,
      totalPengeluaran: report.totalPengeluaran,
      saldoAkhir: report.saldoAkhirPeriode,
      columns: report.columns,
      rows: report.rows,
      namaKetua: data.pengaturan.namaKetua,
      namaBendahara: data.pengaturan.namaBendahara,
      namaMengetahui: data.pengaturan.namaMengetahui,
      ringkasanTambahan: report.ringkasanTambahan,
    });
    onNotify('Laporan PDF A4 berhasil diunduh.');
  };

  const handleExportExcel = () => {
    exportToExcel10Sheets(data);
    onNotify('File Excel 10 sheet (kompatibel Google Spreadsheet) berhasil diunduh.');
  };

  return (
    <div className="space-y-5">
      {/* Controls (hidden on print) */}
      <div className="no-print bg-white border border-[#E0E5DF] rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-[#56665F] mb-1">
              Jenis Laporan
            </label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white"
            >
              {(Object.keys(REPORT_TITLES) as ReportType[]).map((rt) => (
                <option key={rt} value={rt}>
                  {REPORT_TITLES[rt]}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-[#56665F] mb-1">
              Periode Laporan
            </label>
            <select
              value={filter.mode}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  mode: e.target.value as DateRangeFilter['mode'],
                }))
              }
              className="w-full px-3.5 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white"
            >
              <option value="HARIAN">Harian</option>
              <option value="BULANAN">Bulanan</option>
              <option value="ENAM_BULANAN">Enam Bulanan</option>
              <option value="TAHUNAN">Tahunan</option>
              <option value="RENTANG">Tanggal Tertentu</option>
            </select>
          </div>

          <div className="md:col-span-4">
            {filter.mode === 'HARIAN' && (
              <>
                <label className="block text-xs font-medium text-[#56665F] mb-1">Tanggal</label>
                <input
                  type="date"
                  value={filter.tanggal}
                  onChange={(e) => setFilter((p) => ({ ...p, tanggal: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm"
                />
              </>
            )}
            {filter.mode === 'BULANAN' && (
              <>
                <label className="block text-xs font-medium text-[#56665F] mb-1">Bulan</label>
                <input
                  type="month"
                  value={filter.bulan}
                  onChange={(e) => setFilter((p) => ({ ...p, bulan: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm"
                />
              </>
            )}
            {filter.mode === 'ENAM_BULANAN' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">Semester</label>
                  <select
                    value={filter.semester}
                    onChange={(e) =>
                      setFilter((p) => ({ ...p, semester: e.target.value as '1' | '2' }))
                    }
                    className="w-full px-2.5 py-2 border border-[#CFD8D0] rounded-lg text-sm bg-white"
                  >
                    <option value="1">Sem. 1 (Jan–Jun)</option>
                    <option value="2">Sem. 2 (Jul–Des)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">Tahun</label>
                  <input
                    type="number"
                    value={filter.tahun}
                    onChange={(e) => setFilter((p) => ({ ...p, tahun: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono"
                  />
                </div>
              </div>
            )}
            {filter.mode === 'TAHUNAN' && (
              <>
                <label className="block text-xs font-medium text-[#56665F] mb-1">Tahun</label>
                <input
                  type="number"
                  value={filter.tahun}
                  onChange={(e) => setFilter((p) => ({ ...p, tahun: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#CFD8D0] rounded-lg text-sm font-mono"
                />
              </>
            )}
            {filter.mode === 'RENTANG' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">Dari</label>
                  <input
                    type="date"
                    value={filter.dari}
                    onChange={(e) => setFilter((p) => ({ ...p, dari: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-[#CFD8D0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#56665F] mb-1">Sampai</label>
                  <input
                    type="date"
                    value={filter.sampai}
                    onChange={(e) => setFilter((p) => ({ ...p, sampai: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-[#CFD8D0] rounded-lg text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#EEF1ED]">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            CETAK LAPORAN
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#967326] text-white text-xs font-semibold hover:bg-[#7E601D] cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            DOWNLOAD PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-[#CFD8D0] text-[#17231E] text-xs font-semibold hover:bg-[#F2F5F1] cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#15803D]" />
            EXPORT EXCEL (10 Sheet)
          </button>
        </div>
      </div>

      {/* A4 Institutional Print Preview */}
      <div className="print-area bg-white border border-[#E0E5DF] rounded-xl p-6 sm:p-10 space-y-6">
        <div className="text-center border-b-2 border-[#0E3B2E] pb-5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0E3B2E]">
            {data.pengaturan.namaOrganisasi}
          </h2>
          <p className="text-xs text-[#56665F] mt-1">{data.pengaturan.subjudul}</p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-[#17231E]">{REPORT_TITLES[reportType]}</h3>
            <p className="text-xs text-[#56665F]">Periode: {periodLabel}</p>
          </div>
          <p className="text-xs text-[#56665F]">Tanggal Cetak: {formatTanggalPanjang(today)}</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="border border-[#E0E5DF] rounded-lg p-3 bg-[#F8FAF7]">
            <p className="text-[#56665F]">Saldo Awal</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#17231E] tabular-nums">
              {formatRupiah(report.saldoAwalPeriode)}
            </p>
          </div>
          <div className="border border-[#E0E5DF] rounded-lg p-3 bg-[#F8FAF7]">
            <p className="text-[#56665F]">Total Pemasukan</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#15803D] tabular-nums">
              {formatRupiah(report.totalPemasukan)}
            </p>
          </div>
          <div className="border border-[#E0E5DF] rounded-lg p-3 bg-[#F8FAF7]">
            <p className="text-[#56665F]">Total Pengeluaran</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#B91C1C] tabular-nums">
              {formatRupiah(report.totalPengeluaran)}
            </p>
          </div>
          <div className="border border-[#0E3B2E]/25 rounded-lg p-3 bg-[#EEF5F1]">
            <p className="text-[#0E3B2E]">Saldo Akhir</p>
            <p className="mt-1 font-mono text-sm font-bold text-[#0E3B2E] tabular-nums">
              {formatRupiah(report.saldoAkhirPeriode)}
            </p>
          </div>
        </div>

        {report.ringkasanTambahan.length > 0 && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#56665F]">
            {report.ringkasanTambahan.map((rt) => (
              <span key={rt.label}>
                {rt.label}: <strong className="font-mono text-[#17231E]">{rt.value}</strong>
              </span>
            ))}
          </div>
        )}

        <div className="overflow-x-auto border border-[#E0E5DF] rounded-lg">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#0E3B2E] text-white text-left">
                {report.columns.map((c) => (
                  <th key={c} className="px-3.5 py-2.5 font-medium whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1ED]">
              {report.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={report.columns.length}
                    className="px-4 py-8 text-center text-[#56665F]"
                  >
                    Tidak ada transaksi pada periode laporan ini.
                  </td>
                </tr>
              ) : (
                report.rows.map((r, rIdx) => (
                  <tr key={rIdx} className="odd:bg-white even:bg-[#FAFBFA]">
                    {r.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2.5 text-[#17231E] ${
                          cell.startsWith('Rp') ? 'font-mono tabular-nums whitespace-nowrap' : ''
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Signature Blocks */}
        <div className="pt-10 grid grid-cols-1 sm:grid-cols-3 gap-8 text-center text-xs text-[#17231E]">
          <div>
            <p className="text-[#56665F]">Mengetahui,</p>
            <div className="h-16" />
            <p className="border-t border-[#9CA9A2] pt-1.5 font-semibold inline-block min-w-[160px]">
              {data.pengaturan.namaMengetahui || '( .......................... )'}
            </p>
          </div>
          <div>
            <p className="text-[#56665F]">Ketua / Pengurus,</p>
            <div className="h-16" />
            <p className="border-t border-[#9CA9A2] pt-1.5 font-semibold inline-block min-w-[160px]">
              {data.pengaturan.namaKetua || '( .......................... )'}
            </p>
          </div>
          <div>
            <p className="text-[#56665F]">Bendahara,</p>
            <div className="h-16" />
            <p className="border-t border-[#9CA9A2] pt-1.5 font-semibold inline-block min-w-[160px]">
              {data.pengaturan.namaBendahara || '( .......................... )'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
