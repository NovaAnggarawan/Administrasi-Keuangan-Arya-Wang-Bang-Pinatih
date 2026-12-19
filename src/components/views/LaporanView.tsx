import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import {
  AppDataState,
  KasMasuk,
  KATEGORI_KAS_KELUAR_LABEL,
  KATEGORI_KAS_MASUK_LABEL,
  KategoriKasMasuk,
  STATUS_TAGIHAN_LABEL,
} from '../../types';
import { DateRangeFilter, getPeriodLabel, matchesDateFilter } from '../../utils/finance';
import {
  exportReportPDF,
  exportToExcel10Sheets,
  PdfAlign,
  PdfReportSection,
} from '../../utils/export';
import { formatRupiah, formatTanggal, formatTanggalPanjang, getTodayISO } from '../../utils/format';

function getKategoriMasukLabel(kategori: KategoriKasMasuk): string {
  if (kategori === 'BUNGA_WAJIB') return 'Penerimaan Bunga Pinjaman Wajib (15%)';
  if (kategori === 'BUNGA_BEBAS') return 'Penerimaan Bunga Pinjaman Bebas (15%)';
  return KATEGORI_KAS_MASUK_LABEL[kategori] || kategori;
}

function getSumberLabel(sumber: string, kategori: KategoriKasMasuk, anggotaNama?: string): string {
  const base = (sumber || '').trim() || getKategoriMasukLabel(kategori);
  const member = (anggotaNama || '').trim();
  if (member && !base.toLowerCase().includes(member.toLowerCase())) {
    return `${base} (${member})`;
  }
  return base;
}

function extractLoanCodes(sumber: string): string[] {
  const match = sumber.match(/\b((?:PW|PB)-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\b/gi);
  if (match && match.length > 0) return match.map((c) => c.toUpperCase());
  const paren = sumber.match(/\(([^)]+)\)/);
  if (paren && paren[1]) return [paren[1].trim()];
  return [];
}

function formatCombinedLoanCodes(codes: string[]): string {
  const unique = Array.from(new Set(codes.filter(Boolean)));
  if (unique.length === 0) return '';
  if (unique.length === 1) return unique[0];

  const parsed = unique.map((c) => {
    const m = c.match(/^([A-Za-z]+)(-.+)$/);
    return m ? { prefix: m[1], suffix: m[2] } : null;
  });

  if (parsed.every((p) => p !== null && p.suffix === parsed[0]!.suffix)) {
    const prefixes = parsed.map((p) => p!.prefix);
    const suffix = parsed[0]!.suffix;
    const prefixText =
      prefixes.length === 2
        ? `${prefixes[0]} dan ${prefixes[1]}`
        : `${prefixes.slice(0, -1).join(', ')} dan ${prefixes[prefixes.length - 1]}`;
    return `${prefixText} ${suffix}`;
  }

  return unique.length === 2
    ? `${unique[0]} dan ${unique[1]}`
    : `${unique.slice(0, -1).join(', ')} dan ${unique[unique.length - 1]}`;
}

function buildMasukRows(list: KasMasuk[]): string[][] {
  interface MasukEntry {
    tanggal: string;
    isBungaGroup: boolean;
    labelPrefix: string;
    anggotaNama: string;
    codes: string[];
    singleSumber: string;
    jumlah: number;
  }

  const result: MasukEntry[] = [];
  const bungaGroupMap = new Map<string, MasukEntry>();

  for (const k of list) {
    const isBunga = k.kategori === 'BUNGA_WAJIB' || k.kategori === 'BUNGA_BEBAS';
    const memberKey = (k.anggotaId || k.anggotaNama || '').trim().toLowerCase();

    if (isBunga && memberKey) {
      const key = `${k.tanggal}__${memberKey}`;
      const existing = bungaGroupMap.get(key);
      const codes = extractLoanCodes(k.sumber || '');
      const isCicilan = (k.sumber || '').toLowerCase().includes('cicilan');

      if (existing) {
        existing.jumlah += k.jumlah;
        existing.codes.push(...codes);
        if (!isCicilan) existing.labelPrefix = 'Pembayaran Bunga';
        if (!existing.anggotaNama && k.anggotaNama) existing.anggotaNama = k.anggotaNama.trim();
      } else {
        const entry: MasukEntry = {
          tanggal: k.tanggal,
          isBungaGroup: true,
          labelPrefix: isCicilan ? 'Cicilan Bunga' : 'Pembayaran Bunga',
          anggotaNama: (k.anggotaNama || '').trim(),
          codes: [...codes],
          singleSumber: getSumberLabel(k.sumber, k.kategori, k.anggotaNama),
          jumlah: k.jumlah,
        };
        bungaGroupMap.set(key, entry);
        result.push(entry);
      }
    } else {
      result.push({
        tanggal: k.tanggal,
        isBungaGroup: false,
        labelPrefix: '',
        anggotaNama: (k.anggotaNama || '').trim(),
        codes: [],
        singleSumber: getSumberLabel(k.sumber, k.kategori, k.anggotaNama),
        jumlah: k.jumlah,
      });
    }
  }

  return result.map((entry, idx) => {
    let sumberText = entry.singleSumber;
    if (entry.isBungaGroup) {
      const uniqueCodes = Array.from(new Set(entry.codes.filter(Boolean)));
      if (uniqueCodes.length > 1) {
        const combined = formatCombinedLoanCodes(uniqueCodes);
        sumberText = entry.anggotaNama
          ? `${entry.labelPrefix} (${combined}) (${entry.anggotaNama})`
          : `${entry.labelPrefix} (${combined})`;
      }
    }
    return [String(idx + 1), formatTanggal(entry.tanggal), sumberText, formatRupiah(entry.jumlah)];
  });
}

function getKeperluanLabel(keperluan: string, kategoriLabel: string): string {
  return (keperluan || '').trim() || kategoriLabel;
}

function isRupiahCell(val: string): boolean {
  return val.startsWith('Rp') || val.startsWith('-Rp');
}

type ReportType =
  | 'REKAPITULASI'
  | 'KAS_MASUK'
  | 'KAS_KELUAR'
  | 'SALDO_KAS'
  | 'PINJAMAN_WAJIB'
  | 'PINJAMAN_BEBAS'
  | 'PEMBAYARAN_BUNGA'
  | 'TUNGGAKAN';

const REPORT_TITLES: Record<ReportType, string> = {
  REKAPITULASI: 'Laporan Rekapitulasi Keuangan Keluarga',
  KAS_MASUK: 'Laporan Kas Masuk',
  KAS_KELUAR: 'Laporan Kas Keluar',
  SALDO_KAS: 'Laporan Saldo Kas',
  PINJAMAN_WAJIB: 'Laporan Pinjaman Wajib',
  PINJAMAN_BEBAS: 'Laporan Pinjaman Bebas',
  PEMBAYARAN_BUNGA: 'Laporan Pembayaran Bunga',
  TUNGGAKAN: 'Laporan Tunggakan Anggota',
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

    const masukSebelum = activeMasuk
      .filter((k) => matchesDateFilter(k.tanggal, filter).beforeStart)
      .reduce((a, b) => a + b.jumlah, 0);
    const keluarSebelum = activeKeluar
      .filter((k) => matchesDateFilter(k.tanggal, filter).beforeStart)
      .reduce((a, b) => a + b.jumlah, 0);
    const saldoAwalPeriode = data.pengaturan.saldoAwal + masukSebelum - keluarSebelum;

    const masukRange = activeMasuk
      .filter((k) => k.jumlah > 0 && matchesDateFilter(k.tanggal, filter).inRange)
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    const keluarRange = activeKeluar
      .filter((k) => k.jumlah > 0 && matchesDateFilter(k.tanggal, filter).inRange)
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));

    const totalPemasukan = masukRange.reduce((a, b) => a + b.jumlah, 0);
    const totalPengeluaran = keluarRange.reduce((a, b) => a + b.jumlah, 0);
    const saldoAkhirPeriode = saldoAwalPeriode + totalPemasukan - totalPengeluaran;

    const bungaWajib = masukRange
      .filter((k) => k.kategori === 'BUNGA_WAJIB')
      .reduce((a, b) => a + b.jumlah, 0);
    const bungaBebas = masukRange
      .filter((k) => k.kategori === 'BUNGA_BEBAS')
      .reduce((a, b) => a + b.jumlah, 0);
    const pokokKembali = masukRange
      .filter((k) => k.kategori === 'POKOK_WAJIB' || k.kategori === 'POKOK_BEBAS')
      .reduce((a, b) => a + b.jumlah, 0);

    let columns: string[] = [];
    let rows: string[][] = [];
    let columnAligns: PdfAlign[] | undefined;
    let sections: PdfReportSection[] | undefined;
    let hasSectionsMode = false;
    let ringkasanTambahan: Array<{ label: string; value: string }> = [];

    const addIfPositive = (label: string, val: number) => {
      if (val > 0) {
        ringkasanTambahan.push({ label, value: formatRupiah(val) });
      }
    };

    if (reportType === 'REKAPITULASI') {
      hasSectionsMode = true;
      sections = [];
      let secIndex = 0;
      const nextLetter = () => String.fromCharCode(65 + secIndex++);

      if (masukRange.length > 0) {
        sections.push({
          title: `${nextLetter()}. PEMASUKAN (KAS MASUK)`,
          columns: ['No', 'Tanggal', 'Sumber Pemasukan', 'Jumlah'],
          columnAligns: ['center', 'left', 'left', 'right'],
          columnWidths: { 0: 10, 1: 26, 3: 36 },
          rows: buildMasukRows(masukRange),
          footerLabel: 'TOTAL PEMASUKAN',
          footerValue: formatRupiah(totalPemasukan),
          accentColor: [21, 128, 61],
        });
      }

      if (keluarRange.length > 0) {
        sections.push({
          title: `${nextLetter()}. PENGELUARAN (KAS KELUAR)`,
          columns: ['No', 'Tanggal', 'Keperluan', 'Jumlah'],
          columnAligns: ['center', 'left', 'left', 'right'],
          columnWidths: { 0: 10, 1: 26, 3: 36 },
          rows: keluarRange.map((k, i) => {
            const katLabel = KATEGORI_KAS_KELUAR_LABEL[k.kategori] || k.kategori;
            return [
              String(i + 1),
              formatTanggal(k.tanggal),
              getKeperluanLabel(k.keperluan, katLabel),
              formatRupiah(k.jumlah),
            ];
          }),
          footerLabel: 'TOTAL PENGELUARAN',
          footerValue: formatRupiah(totalPengeluaran),
          accentColor: [185, 28, 28],
        });
      }
    } else if (reportType === 'KAS_MASUK') {
      hasSectionsMode = true;
      addIfPositive('Penerimaan Bunga Wajib', bungaWajib);
      addIfPositive('Penerimaan Bunga Bebas', bungaBebas);
      addIfPositive('Pengembalian Pokok', pokokKembali);

      columns = ['No', 'Tanggal', 'Sumber Pemasukan', 'Jumlah'];
      columnAligns = ['center', 'left', 'left', 'right'];
      rows = buildMasukRows(masukRange);
      sections =
        rows.length > 0
          ? [
              {
                title: 'A. PEMASUKAN (KAS MASUK)',
                columns,
                columnAligns,
                columnWidths: { 0: 10, 1: 26, 3: 36 },
                rows,
                footerLabel: 'TOTAL PEMASUKAN',
                footerValue: formatRupiah(totalPemasukan),
                accentColor: [21, 128, 61],
              },
            ]
          : [];
    } else if (reportType === 'KAS_KELUAR') {
      hasSectionsMode = true;
      columns = ['No', 'Tanggal', 'Keperluan', 'Jumlah'];
      columnAligns = ['center', 'left', 'left', 'right'];
      rows = keluarRange.map((k, i) => {
        const katLabel = KATEGORI_KAS_KELUAR_LABEL[k.kategori] || k.kategori;
        return [
          String(i + 1),
          formatTanggal(k.tanggal),
          getKeperluanLabel(k.keperluan, katLabel),
          formatRupiah(k.jumlah),
        ];
      });
      sections =
        rows.length > 0
          ? [
              {
                title: 'A. PENGELUARAN (KAS KELUAR)',
                columns,
                columnAligns,
                columnWidths: { 0: 10, 1: 26, 3: 36 },
                rows,
                footerLabel: 'TOTAL PENGELUARAN',
                footerValue: formatRupiah(totalPengeluaran),
                accentColor: [185, 28, 28],
              },
            ]
          : [];
    } else if (reportType === 'SALDO_KAS') {
      hasSectionsMode = true;
      sections = [];
      let secIndex = 0;
      const nextLetter = () => String.fromCharCode(65 + secIndex++);

      if (masukRange.length > 0) {
        sections.push({
          title: `${nextLetter()}. PEMASUKAN (KAS MASUK)`,
          columns: ['No', 'Tanggal', 'Sumber Pemasukan', 'Jumlah'],
          columnAligns: ['center', 'left', 'left', 'right'],
          columnWidths: { 0: 10, 1: 26, 3: 36 },
          rows: buildMasukRows(masukRange),
          footerLabel: 'TOTAL PEMASUKAN',
          footerValue: formatRupiah(totalPemasukan),
          accentColor: [21, 128, 61],
        });
      }

      if (keluarRange.length > 0) {
        sections.push({
          title: `${nextLetter()}. PENGELUARAN (KAS KELUAR)`,
          columns: ['No', 'Tanggal', 'Keperluan', 'Jumlah'],
          columnAligns: ['center', 'left', 'left', 'right'],
          columnWidths: { 0: 10, 1: 26, 3: 36 },
          rows: keluarRange.map((k, i) => {
            const katLabel = KATEGORI_KAS_KELUAR_LABEL[k.kategori] || k.kategori;
            return [
              String(i + 1),
              formatTanggal(k.tanggal),
              getKeperluanLabel(k.keperluan, katLabel),
              formatRupiah(k.jumlah),
            ];
          }),
          footerLabel: 'TOTAL PENGELUARAN',
          footerValue: formatRupiah(totalPengeluaran),
          accentColor: [185, 28, 28],
        });
      }
    } else if (reportType === 'PINJAMAN_WAJIB') {
      const list = data.pinjamanWajib.filter((p) => p.pokokAwal > 0 || p.sisaPokok > 0);
      columns = ['No', 'Kode', 'Nama Anggota', 'Pokok Awal', 'Sisa Pokok', 'Status'];
      columnAligns = ['center', 'left', 'left', 'right', 'right', 'center'];
      rows = list.map((p, i) => [
        String(i + 1),
        p.kodePinjaman,
        p.anggotaNama,
        formatRupiah(p.pokokAwal),
        formatRupiah(p.sisaPokok),
        p.status,
      ]);
    } else if (reportType === 'PINJAMAN_BEBAS') {
      const list = data.pinjamanBebas.filter((p) => p.pokokAwal > 0 || p.sisaPokok > 0);
      columns = ['No', 'Kode', 'Peminjam', 'Pokok Awal', 'Sisa Pokok', 'Jatuh Tempo', 'Status'];
      columnAligns = ['center', 'left', 'left', 'right', 'right', 'left', 'center'];
      rows = list.map((p, i) => [
        String(i + 1),
        p.kodePinjaman,
        p.anggotaNama,
        formatRupiah(p.pokokAwal),
        formatRupiah(p.sisaPokok),
        formatTanggal(p.jatuhTempo),
        p.status,
      ]);
    } else if (reportType === 'PEMBAYARAN_BUNGA') {
      hasSectionsMode = true;
      const bungaRows = masukRange.filter(
        (k) => k.kategori === 'BUNGA_WAJIB' || k.kategori === 'BUNGA_BEBAS',
      );
      addIfPositive('Penerimaan Bunga Wajib', bungaWajib);
      addIfPositive('Penerimaan Bunga Bebas', bungaBebas);

      columns = ['No', 'Tanggal', 'Sumber Pemasukan', 'Jumlah'];
      columnAligns = ['center', 'left', 'left', 'right'];
      rows = buildMasukRows(bungaRows);
      sections =
        rows.length > 0
          ? [
              {
                title: 'A. PENERIMAAN BUNGA (TERMASUK PEMASUKAN)',
                columns,
                columnAligns,
                columnWidths: { 0: 10, 1: 26, 3: 36 },
                rows,
                footerLabel: 'TOTAL PENERIMAAN BUNGA',
                footerValue: formatRupiah(bungaWajib + bungaBebas),
                accentColor: [21, 128, 61],
              },
            ]
          : [];
    } else if (reportType === 'TUNGGAKAN') {
      const tunggakan = data.tagihan
        .filter((t) => t.sisaBunga > 0)
        .sort((a, b) => a.tanggalRahina.localeCompare(b.tanggalRahina));
      const totalT = tunggakan.reduce((a, b) => a + b.sisaBunga, 0);
      if (tunggakan.length > 0) {
        ringkasanTambahan = [
          { label: 'Jumlah Tagihan Tertunggak', value: `${tunggakan.length}` },
          { label: 'Total Tunggakan Bunga', value: formatRupiah(totalT) },
        ];
      }
      columns = ['No', 'Anggota', 'Jenis / Kode', 'Periode', 'Jatuh Tempo', 'Sisa Bunga', 'Status'];
      columnAligns = ['center', 'left', 'left', 'left', 'left', 'right', 'center'];
      rows = tunggakan.map((t, i) => [
        String(i + 1),
        t.anggotaNama,
        `${t.loanType} · ${t.kodePinjaman}`,
        t.periodeNama,
        formatTanggal(t.tanggalRahina),
        formatRupiah(t.sisaBunga),
        STATUS_TAGIHAN_LABEL[t.status],
      ]);
    }

    return {
      saldoAwalPeriode,
      totalPemasukan,
      totalPengeluaran,
      saldoAkhirPeriode,
      columns,
      rows,
      columnAligns,
      sections,
      hasSectionsMode,
      ringkasanTambahan,
    };
  }, [data, filter, reportType]);

  const handleDownloadPdf = async () => {
    await exportReportPDF({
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
      columnAligns: report.columnAligns,
      sections: report.sections,
      hasSectionsMode: report.hasSectionsMode,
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
      <div className="no-print bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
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

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-2 border-t border-[#EEF1ED]">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Cetak</span>
            <span className="hidden sm:inline">CETAK LAPORAN</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-[#967326] text-white text-xs font-semibold hover:bg-[#7E601D] cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">PDF</span>
            <span className="hidden sm:inline">DOWNLOAD PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="col-span-2 sm:col-span-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-white border border-[#CFD8D0] text-[#17231E] text-xs font-semibold hover:bg-[#F2F5F1] cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#15803D] shrink-0" />
            EXPORT EXCEL (10 Sheet)
          </button>
        </div>
      </div>

      {/* A4 Institutional Print Preview */}
      <div className="print-area bg-white border border-[#E0E5DF] rounded-2xl sm:rounded-xl p-4 sm:p-10 space-y-5 sm:space-y-6">
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-5 border-b-2 border-[#0E3B2E] pb-4 sm:pb-5">
          <img
            src="/assets/aistudio/image_b992239c.png"
            alt="Logo Arya Wang Bang Pinatih"
            className="w-14 h-14 sm:w-20 sm:h-20 object-contain shrink-0"
          />
          <div className="text-center sm:text-left">
            <h2 className="font-display text-xl sm:text-3xl font-bold text-[#0E3B2E] leading-tight">
              {data.pengaturan.namaOrganisasi}
            </h2>
            <p className="text-xs text-[#56665F] mt-1">{data.pengaturan.subjudul}</p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-[#17231E]">{REPORT_TITLES[reportType]}</h3>
            <p className="text-xs text-[#56665F]">Periode: {periodLabel}</p>
          </div>
          <p className="text-xs text-[#56665F]">Tanggal Cetak: {formatTanggalPanjang(today)}</p>
        </div>

        {/* Saldo Awal Bar (disembunyikan jika 0) */}
        {report.saldoAwalPeriode !== 0 && (
          <div className="border border-[#E0E5DF] rounded-lg px-4 py-3 bg-[#F8FAF7] flex items-center justify-between text-xs">
            <span className="text-[#56665F] font-medium">Saldo Awal Periode</span>
            <span className="font-mono text-sm font-semibold text-[#17231E] tabular-nums whitespace-nowrap">
              {formatRupiah(report.saldoAwalPeriode)}
            </span>
          </div>
        )}

        {report.ringkasanTambahan.length > 0 && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#56665F]">
            {report.ringkasanTambahan.map((rt) => (
              <span key={rt.label}>
                {rt.label}:{' '}
                <strong className="font-mono text-[#17231E] tabular-nums whitespace-nowrap">
                  {rt.value}
                </strong>
              </span>
            ))}
          </div>
        )}

        {/* SEPARATED SECTIONS (Pemasukan & Pengeluaran saja, tanpa bagian kosong) */}
        {report.hasSectionsMode ? (
          report.sections && report.sections.length > 0 ? (
            <div className="space-y-6">
              {report.sections.map((sec) => {
                const headerBg =
                  sec.accentColor && sec.accentColor[0] === 21
                    ? 'bg-[#15803D]'
                    : sec.accentColor && sec.accentColor[0] === 185
                      ? 'bg-[#B91C1C]'
                      : 'bg-[#0E3B2E]';
                const footerText =
                  sec.accentColor && sec.accentColor[0] === 21
                    ? 'text-[#15803D]'
                    : sec.accentColor && sec.accentColor[0] === 185
                      ? 'text-[#B91C1C]'
                      : 'text-[#0E3B2E]';
                const aligns =
                  sec.columnAligns ||
                  sec.columns.map((_, idx) => (idx === sec.columns.length - 1 ? 'right' : 'left'));
                const alignClass = (al?: PdfAlign) =>
                  al === 'right' ? 'text-right' : al === 'center' ? 'text-center' : 'text-left';

                return (
                  <div key={sec.title} className="space-y-2">
                    <h4 className={`text-xs font-bold tracking-wide ${footerText}`}>{sec.title}</h4>
                    <div className="overflow-x-auto border border-[#E0E5DF] rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className={`${headerBg} text-white`}>
                            {sec.columns.map((c, idx) => (
                              <th
                                key={c}
                                className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${alignClass(aligns[idx])}`}
                              >
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EEF1ED]">
                          {sec.rows.map((r, rIdx) => (
                            <tr key={rIdx} className="odd:bg-white even:bg-[#FAFBFA]">
                              {r.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`px-3.5 py-2.5 text-[#17231E] ${alignClass(aligns[cIdx])} ${
                                    isRupiahCell(cell)
                                      ? 'font-mono tabular-nums whitespace-nowrap'
                                      : ''
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                        {sec.footerLabel && sec.footerValue && (
                          <tfoot>
                            <tr
                              className={`bg-[#F4F7F4] border-t border-[#D6DED6] font-bold ${footerText}`}
                            >
                              <td
                                colSpan={Math.max(1, sec.columns.length - 1)}
                                className="px-3.5 py-2.5 text-right"
                              >
                                {sec.footerLabel}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                {sec.footerValue}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="border border-[#E0E5DF] bg-[#FAFBFA] rounded-lg px-4 py-7 text-center text-xs text-[#56665F]">
              Tidak ada transaksi bernilai pada periode laporan ini.
            </div>
          )
        ) : (
          <div className="overflow-x-auto border border-[#E0E5DF] rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#0E3B2E] text-white">
                  {report.columns.map((c, idx) => {
                    const al = report.columnAligns?.[idx];
                    const cls =
                      al === 'right' ? 'text-right' : al === 'center' ? 'text-center' : 'text-left';
                    return (
                      <th key={c} className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${cls}`}>
                        {c}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1ED]">
                {report.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={report.columns.length}
                      className="px-4 py-8 text-center text-[#56665F]"
                    >
                      Tidak ada data pada periode laporan ini.
                    </td>
                  </tr>
                ) : (
                  report.rows.map((r, rIdx) => (
                    <tr key={rIdx} className="odd:bg-white even:bg-[#FAFBFA]">
                      {r.map((cell, cIdx) => {
                        const al = report.columnAligns?.[cIdx];
                        const cls =
                          al === 'right'
                            ? 'text-right'
                            : al === 'center'
                              ? 'text-center'
                              : 'text-left';
                        return (
                          <td
                            key={cIdx}
                            className={`px-3.5 py-2.5 text-[#17231E] ${cls} ${
                              isRupiahCell(cell) ? 'font-mono tabular-nums whitespace-nowrap' : ''
                            }`}
                          >
                            {cell}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TOTAL PEMASUKAN, TOTAL PENGELUARAN (jika ada), DAN SALDO AKHIR KAS (CETAK TEBAL, PALING BAWAH) */}
        <div className="border border-[#CFD8D0] rounded-lg overflow-hidden">
          {(report.totalPemasukan > 0 || report.totalPengeluaran > 0) && (
            <>
              <div
                className={`grid grid-cols-1 ${
                  report.totalPemasukan > 0 && report.totalPengeluaran > 0
                    ? 'sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E0E5DF]'
                    : ''
                } bg-[#F8FAF7] text-xs`}
              >
                {report.totalPemasukan > 0 && (
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <span className="font-semibold text-[#15803D]">Total Pemasukan</span>
                    <span className="font-mono text-sm font-bold text-[#15803D] tabular-nums whitespace-nowrap">
                      {formatRupiah(report.totalPemasukan)}
                    </span>
                  </div>
                )}
                {report.totalPengeluaran > 0 && (
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <span className="font-semibold text-[#B91C1C]">Total Pengeluaran</span>
                    <span className="font-mono text-sm font-bold text-[#B91C1C] tabular-nums whitespace-nowrap">
                      {formatRupiah(report.totalPengeluaran)}
                    </span>
                  </div>
                )}
              </div>
              <div className="px-4 py-2 bg-white border-t border-[#E0E5DF] text-[11px] text-[#56665F] tabular-nums">
                Perhitungan:{' '}
                {[
                  report.saldoAwalPeriode !== 0
                    ? `Saldo Awal (${formatRupiah(report.saldoAwalPeriode)})`
                    : '',
                  report.totalPemasukan > 0
                    ? `${report.saldoAwalPeriode !== 0 ? '+ ' : ''}Total Pemasukan (${formatRupiah(report.totalPemasukan)})`
                    : '',
                  report.totalPengeluaran > 0
                    ? `${
                        report.saldoAwalPeriode !== 0 || report.totalPemasukan > 0 ? '− ' : '−'
                      }Total Pengeluaran (${formatRupiah(report.totalPengeluaran)})`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              </div>
            </>
          )}
          <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0E3B2E] text-white flex items-center justify-between gap-3">
            <span className="text-xs sm:text-base font-bold tracking-wide">SALDO AKHIR KAS</span>
            <span className="font-mono text-base sm:text-xl font-bold text-[#E5CD8A] tabular-nums whitespace-nowrap">
              {formatRupiah(report.saldoAkhirPeriode)}
            </span>
          </div>
        </div>

        {/* Signature Blocks */}
        <div className="pt-8 grid grid-cols-1 sm:grid-cols-3 gap-8 text-center text-xs text-[#17231E]">
          <div>
            <p className="text-[#56665F]">Mengetahui,</p>
            <div className="h-16" />
            <p className="border-b border-[#9CA9A2] pb-1 font-semibold inline-block min-w-[160px]">
              {data.pengaturan.namaMengetahui || '( .......................... )'}
            </p>
          </div>
          <div>
            <p className="text-[#56665F]">Ketua / Pengurus,</p>
            <div className="h-16" />
            <p className="border-b border-[#9CA9A2] pb-1 font-semibold inline-block min-w-[160px]">
              {data.pengaturan.namaKetua || '( .......................... )'}
            </p>
          </div>
          <div>
            <p className="text-[#56665F]">Bendahara,</p>
            <div className="h-16" />
            <p className="border-b border-[#9CA9A2] pb-1 font-semibold inline-block min-w-[160px]">
              {data.pengaturan.namaBendahara || '( .......................... )'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
