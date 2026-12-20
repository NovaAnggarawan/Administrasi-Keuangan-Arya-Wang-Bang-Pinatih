import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AppDataState,
  KATEGORI_KAS_KELUAR_LABEL,
  KATEGORI_KAS_MASUK_LABEL,
  STATUS_TAGIHAN_LABEL,
} from '../types';
import { formatRupiah, formatTanggal, formatTanggalPanjang, getTodayISO } from './format';

/**
 * Mengekspor seluruh database ke 1 file Excel (.xlsx) dengan 10 sheet sesuai
 * struktur Google Spreadsheet yang diminta.
 */
export function exportToExcel10Sheets(data: AppDataState) {
  const wb = XLSX.utils.book_new();

  // 1. Anggota
  const anggotaRows = data.anggota.map((a, i) => ({
    No: i + 1,
    ID_Anggota: a.id,
    Nomor_Anggota: a.nomorAnggota,
    Nama_Lengkap: a.nama,
    Alamat_Kelompok: a.alamatKelompok,
    Telepon: a.telepon,
    Status: a.statusAktif ? 'Aktif' : 'Nonaktif',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(anggotaRows), 'Anggota');

  // 2. Pinjaman_Wajib
  const wajibRows = data.pinjamanWajib.map((p, i) => ({
    No: i + 1,
    ID_Pinjaman: p.id,
    Kode: p.kodePinjaman,
    ID_Anggota: p.anggotaId,
    Nama_Anggota: p.anggotaNama,
    Pokok_Awal: p.pokokAwal,
    Sisa_Pokok: p.sisaPokok,
    Bunga_Persen: p.sukuBungaPersen,
    Tanggal_Mulai: p.tanggalMulai,
    Tanggal_Lunas: p.tanggalLunas,
    Status: p.status,
    Keterangan: p.keterangan,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wajibRows), 'Pinjaman_Wajib');

  // 3. Pinjaman_Bebas
  const bebasRows = data.pinjamanBebas.map((p, i) => ({
    No: i + 1,
    ID_Pinjaman: p.id,
    Kode: p.kodePinjaman,
    ID_Anggota: p.anggotaId,
    Nama_Anggota: p.anggotaNama,
    Pokok_Awal: p.pokokAwal,
    Sisa_Pokok: p.sisaPokok,
    Bunga_Persen: p.sukuBungaPersen,
    Tanggal_Pinjam: p.tanggalPinjam,
    Jatuh_Tempo: p.jatuhTempo,
    Tanggal_Lunas: p.tanggalLunas,
    Status: p.status,
    Keterangan: p.keterangan,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bebasRows), 'Pinjaman_Bebas');

  // 4. Periode_Pembayaran
  const periodeRows = data.periode.map((p, i) => ({
    No: i + 1,
    ID_Periode: p.id,
    Nama_Periode: p.namaPeriode,
    Tanggal_Rahina_Anggarkasih_Julungwangi: p.tanggalRahina,
    Tahun: p.tahun,
    Periode_Ke: p.periodeKe,
    Status: p.status,
    Catatan: p.catatan,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(periodeRows), 'Periode_Pembayaran');

  // 5. Pembayaran (gabungan riwayat pembayaran & tagihan bunga)
  const bayarRows = data.pembayaran.map((p, i) => ({
    No: i + 1,
    ID_Pembayaran: p.id,
    Kode_Transaksi: p.kodeTransaksi,
    Tanggal: p.tanggal,
    Nama_Anggota: p.anggotaNama,
    Jenis_Transaksi: p.jenisTransaksi,
    Jenis_Pinjaman: p.loanType,
    Pokok_Wajib: p.nominalPokokWajib,
    Bunga_Wajib: p.nominalBungaWajib,
    Pokok_Bebas: p.nominalPokokBebas,
    Bunga_Bebas: p.nominalBungaBebas,
    Total_Bayar: p.totalBayar,
    Dibatalkan: p.dibatalkan ? 'Ya' : 'Tidak',
    Keterangan: p.keterangan,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bayarRows), 'Pembayaran');

  // 6. Kas_Masuk
  const masukRows = data.kasMasuk.map((k, i) => ({
    No: i + 1,
    ID_Kas_Masuk: k.id,
    Tanggal: k.tanggal,
    Sumber: k.sumber,
    Kategori: KATEGORI_KAS_MASUK_LABEL[k.kategori] || k.kategori,
    Nama_Anggota: k.anggotaNama,
    Jumlah: k.jumlah,
    Ref_Pembayaran: k.referensiPembayaranId,
    Status: k.dibatalkan ? 'Dibatalkan' : 'Aktif',
    Keterangan: k.keterangan,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(masukRows), 'Kas_Masuk');

  // 7. Kas_Keluar
  const keluarRows = data.kasKeluar.map((k, i) => ({
    No: i + 1,
    ID_Kas_Keluar: k.id,
    Tanggal: k.tanggal,
    Kategori: KATEGORI_KAS_KELUAR_LABEL[k.kategori] || k.kategori,
    Keperluan: k.keperluan,
    Jumlah: k.jumlah,
    Bukti_Transaksi: k.buktiRef,
    Status: k.dibatalkan ? 'Dibatalkan' : 'Aktif',
    Keterangan: k.keterangan,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(keluarRows), 'Kas_Keluar');

  // 8. Saldo_Kas
  const totalMasuk = data.kasMasuk.filter((k) => !k.dibatalkan).reduce((a, b) => a + b.jumlah, 0);
  const totalKeluar = data.kasKeluar.filter((k) => !k.dibatalkan).reduce((a, b) => a + b.jumlah, 0);
  const totalBunga = data.kasMasuk
    .filter((k) => !k.dibatalkan && (k.kategori === 'BUNGA_WAJIB' || k.kategori === 'BUNGA_BEBAS'))
    .reduce((a, b) => a + b.jumlah, 0);
  const totalPokokKembali = data.kasMasuk
    .filter((k) => !k.dibatalkan && (k.kategori === 'POKOK_WAJIB' || k.kategori === 'POKOK_BEBAS'))
    .reduce((a, b) => a + b.jumlah, 0);
  const saldoRows = [
    { Uraian: 'Saldo Awal Kas', Nominal: data.pengaturan.saldoAwal },
    { Uraian: 'Total Kas Masuk (Aktif)', Nominal: totalMasuk },
    { Uraian: '  - Pendapatan Bunga (Wajib + Bebas)', Nominal: totalBunga },
    { Uraian: '  - Pengembalian Pokok Pinjaman', Nominal: totalPokokKembali },
    { Uraian: 'Total Kas Keluar (Aktif)', Nominal: totalKeluar },
    { Uraian: 'Saldo Akhir Kas', Nominal: data.pengaturan.saldoAwal + totalMasuk - totalKeluar },
    { Uraian: 'Tanggal Ekspor', Nominal: getTodayISO() },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(saldoRows), 'Saldo_Kas');

  // 9. Riwayat_Transaksi
  const riwayatRows = data.riwayat.map((r, i) => ({
    No: i + 1,
    Tanggal: r.tanggal,
    Jenis_Aktivitas: r.jenisAktivitas,
    Entitas: r.entitas,
    Referensi: r.referensiId,
    Anggota: r.anggotaNama,
    Nominal: r.nominal,
    Keterangan: r.keterangan,
    Oleh: r.aktorEmail,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(riwayatRows), 'Riwayat_Transaksi');

  // 10. Pengaturan
  const pengaturanRows = [
    { Kunci: 'Nama Organisasi', Nilai: data.pengaturan.namaOrganisasi },
    { Kunci: 'Subjudul', Nilai: data.pengaturan.subjudul },
    { Kunci: 'Saldo Awal', Nilai: String(data.pengaturan.saldoAwal) },
    { Kunci: 'Suku Bunga Default (%)', Nilai: String(data.pengaturan.sukuBungaDefault) },
    { Kunci: 'Rahina Anggarkasih Julungwangi Berikutnya', Nilai: data.pengaturan.nextRahinaDate },
    { Kunci: 'Label Rahina', Nilai: data.pengaturan.nextRahinaLabel },
    { Kunci: 'Ketua/Pengurus', Nilai: data.pengaturan.namaKetua },
    { Kunci: 'Bendahara', Nilai: data.pengaturan.namaBendahara },
    { Kunci: 'Mengetahui', Nilai: data.pengaturan.namaMengetahui },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pengaturanRows), 'Pengaturan');

  // Bonus: sheet tagihan bunga per periode
  const tagihanRows = data.tagihan.map((t, i) => ({
    No: i + 1,
    Periode: t.periodeNama,
    Tanggal_Rahina: t.tanggalRahina,
    Jenis_Pinjaman: t.loanType,
    Kode_Pinjaman: t.kodePinjaman,
    Nama_Anggota: t.anggotaNama,
    Dasar_Sisa_Pokok: t.dasarPokok,
    Bunga_Persen: t.sukuBungaPersen,
    Nominal_Bunga: t.nominalBunga,
    Bunga_Dibayar: t.bungaDibayar,
    Sisa_Bunga: t.sisaBunga,
    Tanggal_Bayar: t.tanggalBayar,
    Status: STATUS_TAGIHAN_LABEL[t.status],
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tagihanRows), 'Tagihan_Bunga');

  const fileName = `Keuangan_Arya_Wang_Bang_Pinatih_${getTodayISO()}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export type PdfAlign = 'left' | 'center' | 'right';

export interface PdfReportSection {
  title: string;
  columns: string[];
  rows: string[][];
  footerLabel?: string;
  footerValue?: string;
  accentColor?: [number, number, number];
  columnAligns?: PdfAlign[];
  columnWidths?: Record<number, number>;
}

export interface PdfReportPayload {
  namaOrganisasi: string;
  subjudul: string;
  judulLaporan: string;
  periodeLabel: string;
  saldoAwal: number;
  totalPemasukan: number;
  totalPengeluaran: number;
  saldoAkhir: number;
  columns: string[];
  rows: string[][];
  columnAligns?: PdfAlign[];
  sections?: PdfReportSection[];
  hasSectionsMode?: boolean;
  namaKetua: string;
  namaBendahara: string;
  namaMengetahui: string;
  ringkasanTambahan?: Array<{ label: string; value: string }>;
  showCashTotals?: boolean;
}

/** Normalisasi karakter khusus agar lebar dan perataan teks Helvetica di jsPDF akurat. */
function pdfText(val: string): string {
  return (val || '').replace(/\u00A0/g, ' ').replace(/\u2212/g, '-');
}

let cachedLogoDataUrl: string | null = null;
async function loadLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch('/assets/aistudio/image_b992239c.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (dataUrl) cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

export async function exportReportPDF(payload: PdfReportPayload) {
  const logoDataUrl = await loadLogoDataUrl();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 28;
  const showCashTotals = payload.showCashTotals !== false;

  // Header strip hijau tua & emas
  doc.setFillColor(14, 59, 46);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(184, 144, 56);
  doc.rect(0, 26, pageWidth, 1.4, 'F');

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 3.5, 19, 19, 2.5, 2.5, 'F');
    try {
      doc.addImage(logoDataUrl, 'PNG', 15, 4.5, 17, 17);
    } catch {
      // Abaikan jika gagal menyisipkan gambar
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(pdfText(payload.namaOrganisasi.toUpperCase()), pageWidth / 2 + (logoDataUrl ? 6 : 0), 11, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(235, 222, 185);
  doc.text(pdfText(payload.subjudul), pageWidth / 2 + (logoDataUrl ? 6 : 0), 17.5, {
    align: 'center',
  });

  // Judul & periode
  doc.setTextColor(23, 35, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfText(payload.judulLaporan), 14, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(86, 102, 95);
  doc.text(pdfText(`Periode: ${payload.periodeLabel}`), 14, 42);
  doc.text(pdfText(`Tanggal Cetak: ${formatTanggalPanjang(getTodayISO())}`), pageWidth - 14, 42, {
    align: 'right',
  });

  let cursorY = 48;

  // Tampilkan Saldo Awal Periode hanya jika nilainya tidak kosong (bukan 0)
  if (showCashTotals && payload.saldoAwal !== 0) {
    doc.setFillColor(246, 248, 245);
    doc.setDrawColor(224, 229, 223);
    doc.roundedRect(14, cursorY, contentWidth, 10, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(86, 102, 95);
    doc.text('Saldo Awal Periode', 18, cursorY + 6.3);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 35, 30);
    doc.text(pdfText(formatRupiah(payload.saldoAwal)), pageWidth - 18, cursorY + 6.3, {
      align: 'right',
    });
    cursorY += 15;
  }

  if (payload.ringkasanTambahan && payload.ringkasanTambahan.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(86, 102, 95);
    const line = payload.ringkasanTambahan
      .map((r) => pdfText(`${r.label}: ${r.value}`))
      .join('   |   ');
    const wrapped = doc.splitTextToSize(line, contentWidth);
    doc.text(wrapped, 14, cursorY + 1);
    cursorY += wrapped.length * 4 + 3;
  }

  const getLastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY;

  const isSectionsMode = payload.hasSectionsMode || Boolean(payload.sections);

  if (isSectionsMode) {
    const nonEmptySections = (payload.sections || []).filter((s) => s.rows.length > 0);
    if (nonEmptySections.length === 0) {
      doc.setFillColor(250, 251, 249);
      doc.setDrawColor(224, 229, 223);
      doc.roundedRect(14, cursorY, contentWidth, 16, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(86, 102, 95);
      doc.text('Tidak ada transaksi bernilai pada periode laporan ini.', pageWidth / 2, cursorY + 9.5, {
        align: 'center',
      });
      cursorY += 22;
    } else {
      for (const sec of nonEmptySections) {
        if (cursorY > 248) {
          doc.addPage();
          cursorY = 20;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        const [r, g, b] = sec.accentColor || [14, 59, 46];
        doc.setTextColor(r, g, b);
        doc.text(pdfText(sec.title), 14, cursorY);
        cursorY += 2.5;

        const aligns: PdfAlign[] =
          sec.columnAligns ||
          sec.columns.map((_, idx) => (idx === sec.columns.length - 1 ? 'right' : 'left'));

        const columnStyles: Record<
          number,
          { halign?: PdfAlign; cellWidth?: number; fontStyle?: 'normal' | 'bold' }
        > = {};
        aligns.forEach((al, idx) => {
          columnStyles[idx] = { halign: al };
          if (sec.columnWidths && sec.columnWidths[idx] !== undefined) {
            columnStyles[idx].cellWidth = sec.columnWidths[idx];
          }
        });

        const headRow = sec.columns.map((col, idx) => ({
          content: pdfText(col),
          styles: { halign: aligns[idx] || 'left' },
        }));

        const bodyRows = sec.rows.map((row) =>
          row.map((cell, idx) => ({
            content: pdfText(cell),
            styles: { halign: aligns[idx] || 'left' },
          })),
        );

        const footRows =
          sec.footerLabel && sec.footerValue
            ? [
                [
                  {
                    content: pdfText(sec.footerLabel),
                    colSpan: Math.max(1, sec.columns.length - 1),
                    styles: {
                      halign: 'right' as const,
                      fontStyle: 'bold' as const,
                      textColor: [r, g, b] as [number, number, number],
                      fillColor: [242, 246, 242] as [number, number, number],
                    },
                  },
                  {
                    content: pdfText(sec.footerValue),
                    styles: {
                      halign: 'right' as const,
                      fontStyle: 'bold' as const,
                      textColor: [r, g, b] as [number, number, number],
                      fillColor: [242, 246, 242] as [number, number, number],
                    },
                  },
                ],
              ]
            : undefined;

        autoTable(doc, {
          startY: cursorY,
          head: [headRow],
          body: bodyRows,
          foot: footRows,
          showFoot: 'lastPage',
          theme: 'grid',
          styles: {
            fontSize: 8.2,
            cellPadding: 2.6,
            textColor: [23, 35, 30],
            lineColor: [224, 229, 223],
            lineWidth: 0.2,
            valign: 'middle',
          },
          headStyles: {
            fillColor: [r, g, b],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8.2,
          },
          footStyles: {
            fillColor: [242, 246, 242],
            textColor: [r, g, b],
            fontStyle: 'bold',
            fontSize: 8.5,
          },
          columnStyles,
          alternateRowStyles: {
            fillColor: [250, 251, 249],
          },
          margin: { left: 14, right: 14 },
        });

        cursorY = getLastY() + 8;
      }
    }
  } else {
    const aligns: PdfAlign[] =
      payload.columnAligns || payload.columns.map(() => 'left');
    const columnStyles: Record<number, { halign: PdfAlign }> = {};
    aligns.forEach((al, idx) => {
      columnStyles[idx] = { halign: al };
    });

    const headRow = payload.columns.map((col, idx) => ({
      content: pdfText(col),
      styles: { halign: aligns[idx] || 'left' },
    }));

    const bodyRows =
      payload.rows.length > 0
        ? payload.rows.map((row) =>
            row.map((cell, idx) => ({
              content: pdfText(cell),
              styles: { halign: aligns[idx] || 'left' },
            })),
          )
        : [
            [
              {
                content: 'Tidak ada data pada periode laporan ini.',
                colSpan: payload.columns.length,
                styles: { halign: 'center' as const, textColor: [86, 102, 95] as [number, number, number] },
              },
            ],
          ];

    autoTable(doc, {
      startY: cursorY,
      head: [headRow],
      body: bodyRows,
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2.6,
        textColor: [23, 35, 30],
        lineColor: [224, 229, 223],
        lineWidth: 0.2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [14, 59, 46],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      columnStyles,
      alternateRowStyles: {
        fillColor: [250, 251, 249],
      },
      margin: { left: 14, right: 14 },
    });
    cursorY = getLastY() + 7;
  }

  // Ringkasan Total Pemasukan & Total Pengeluaran + SALDO AKHIR KAS (CETAK TEBAL, PALING BAWAH)
  if (showCashTotals) {
    if (cursorY > 232) {
      doc.addPage();
      cursorY = 22;
    }

    const hasMasuk = payload.totalPemasukan > 0;
    const hasKeluar = payload.totalPengeluaran > 0;

    if (hasMasuk || hasKeluar) {
      const boxStartY = cursorY;
      const formulaParts: string[] = [];
      if (payload.saldoAwal !== 0) {
        formulaParts.push(`Saldo Awal (${pdfText(formatRupiah(payload.saldoAwal))})`);
      }
      if (hasMasuk) {
        formulaParts.push(
          `${formulaParts.length > 0 ? '+ ' : ''}Total Pemasukan (${pdfText(formatRupiah(payload.totalPemasukan))})`,
        );
      }
      if (hasKeluar) {
        formulaParts.push(
          `${formulaParts.length > 0 ? '- ' : '-'}Total Pengeluaran (${pdfText(formatRupiah(payload.totalPengeluaran))})`,
        );
      }
      const formulaText = `Perhitungan: ${formulaParts.join(' ')}`;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      const formulaLines = doc.splitTextToSize(formulaText, contentWidth - 8);
      const formulaHeight = formulaLines.length * 3.8 + 4;

      // Baris Total Pemasukan & Total Pengeluaran
      const rowH = 9.5;
      doc.setFillColor(248, 250, 247);
      doc.setDrawColor(210, 218, 210);
      doc.rect(14, boxStartY, contentWidth, rowH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);

      if (hasMasuk && hasKeluar) {
        doc.setDrawColor(224, 229, 223);
        doc.line(pageWidth / 2, boxStartY, pageWidth / 2, boxStartY + rowH);

        doc.setTextColor(21, 128, 61);
        doc.text('Total Pemasukan', 18, boxStartY + 6.1);
        doc.text(pdfText(formatRupiah(payload.totalPemasukan)), pageWidth / 2 - 4, boxStartY + 6.1, {
          align: 'right',
        });

        doc.setTextColor(185, 28, 28);
        doc.text('Total Pengeluaran', pageWidth / 2 + 4, boxStartY + 6.1);
        doc.text(pdfText(formatRupiah(payload.totalPengeluaran)), pageWidth - 18, boxStartY + 6.1, {
          align: 'right',
        });
      } else if (hasMasuk) {
        doc.setTextColor(21, 128, 61);
        doc.text('Total Pemasukan', 18, boxStartY + 6.1);
        doc.text(pdfText(formatRupiah(payload.totalPemasukan)), pageWidth - 18, boxStartY + 6.1, {
          align: 'right',
        });
      } else {
        doc.setTextColor(185, 28, 28);
        doc.text('Total Pengeluaran', 18, boxStartY + 6.1);
        doc.text(pdfText(formatRupiah(payload.totalPengeluaran)), pageWidth - 18, boxStartY + 6.1, {
          align: 'right',
        });
      }

      // Baris rumus perhitungan
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(210, 218, 210);
      doc.rect(14, boxStartY + rowH, contentWidth, formulaHeight, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(86, 102, 95);
      doc.text(formulaLines, 18, boxStartY + rowH + 4.8);

      cursorY = boxStartY + rowH + formulaHeight;
    }

    // Baris paling bawah: SALDO AKHIR KAS cetak TEBAL
    doc.setFillColor(14, 59, 46);
    doc.rect(14, cursorY, contentWidth, 13, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(255, 255, 255);
    doc.text('SALDO AKHIR KAS', 18, cursorY + 8.3);
    doc.setTextColor(229, 205, 138);
    doc.text(pdfText(formatRupiah(payload.saldoAkhir)), pageWidth - 18, cursorY + 8.3, {
      align: 'right',
    });
    cursorY += 13;
  }

  // Area tanda tangan (Ketua/Pengurus, Bendahara, Mengetahui)
  const sigY = cursorY + 14 > 252 ? (doc.addPage(), 28) : cursorY + 14;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(23, 35, 30);

  const colW = contentWidth / 3;
  const signers = [
    { role: 'Mengetahui,', name: payload.namaMengetahui || '( ............................ )' },
    { role: 'Ketua / Pengurus,', name: payload.namaKetua || '( ............................ )' },
    { role: 'Bendahara,', name: payload.namaBendahara || '( ............................ )' },
  ];

  signers.forEach((sg, i) => {
    const cx = 14 + colW * i + colW / 2;
    const nameStr = pdfText(sg.name);
    doc.setFont('helvetica', 'normal');
    doc.text(sg.role, cx, sigY, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text(nameStr, cx, sigY + 22, { align: 'center' });
    const halfLineW = Math.max(22, Math.min(colW / 2 - 4, doc.getTextWidth(nameStr) / 2 + 2));
    doc.setDrawColor(160, 170, 165);
    doc.line(cx - halfLineW, sigY + 23.6, cx + halfLineW, sigY + 23.6);
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(120, 130, 125);
    doc.text(
      pdfText(`Dicetak pada ${formatTanggal(getTodayISO())} · Keuangan Keluarga Arya Wang Bang Pinatih`),
      14,
      290,
    );
    doc.text(`Halaman ${p} / ${pageCount}`, pageWidth - 14, 290, { align: 'right' });
  }

  const cleanTitle = payload.judulLaporan.replace(/[^a-zA-Z0-9]+/g, '_');
  doc.save(`${cleanTitle}_${getTodayISO()}.pdf`);
}

export interface ActivityDailyGroup {
  tanggal: string;
  pemasukan: Array<{ uraian: string; keterangan: string; jumlah: number }>;
  pengeluaran: Array<{ uraian: string; keterangan: string; jumlah: number }>;
  totalMasuk: number;
  totalKeluar: number;
  saldoSampaiHariIni: number;
}

export interface ActivityPdfPayload {
  namaOrganisasi: string;
  subjudul: string;
  namaKegiatan: string;
  periodeLabel: string;
  lokasi: string;
  penanggungJawab: string;
  keterangan: string;
  saldoAwal: number;
  days: ActivityDailyGroup[];
  totalPemasukan: number;
  totalPengeluaran: number;
  sisaSaldoAkhir: number;
  namaKetua: string;
  namaBendahara: string;
  namaMengetahui: string;
}

export async function exportActivityReportPDF(payload: ActivityPdfPayload) {
  const logoDataUrl = await loadLogoDataUrl();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 28;

  // Header strip hijau tua & emas
  doc.setFillColor(14, 59, 46);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(184, 144, 56);
  doc.rect(0, 26, pageWidth, 1.4, 'F');

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 3.5, 19, 19, 2.5, 2.5, 'F');
    try {
      doc.addImage(logoDataUrl, 'PNG', 15, 4.5, 17, 17);
    } catch {
      // Abaikan jika gagal menyisipkan gambar
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(pdfText(payload.namaOrganisasi.toUpperCase()), pageWidth / 2 + (logoDataUrl ? 6 : 0), 11, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(235, 222, 185);
  doc.text(pdfText(payload.subjudul), pageWidth / 2 + (logoDataUrl ? 6 : 0), 17.5, {
    align: 'center',
  });

  // Judul kegiatan & metadata
  doc.setTextColor(23, 35, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfText(`Laporan Kegiatan: ${payload.namaKegiatan}`), 14, 35);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(86, 102, 95);
  doc.text(pdfText(`Tanggal Kegiatan: ${payload.periodeLabel}`), 14, 41);
  doc.text(pdfText(`Tanggal Cetak: ${formatTanggalPanjang(getTodayISO())}`), pageWidth - 14, 41, {
    align: 'right',
  });

  let cursorY = 46;
  const metaParts: string[] = [];
  if (payload.lokasi) metaParts.push(`Lokasi: ${payload.lokasi}`);
  if (payload.penanggungJawab) metaParts.push(`Penanggung Jawab: ${payload.penanggungJawab}`);
  if (metaParts.length > 0) {
    doc.text(pdfText(metaParts.join('   |   ')), 14, cursorY);
    cursorY += 4.8;
  }
  if (payload.keterangan) {
    const wrappedKet = doc.splitTextToSize(pdfText(`Catatan: ${payload.keterangan}`), contentWidth);
    doc.text(wrappedKet, 14, cursorY);
    cursorY += wrappedKet.length * 3.8 + 1.5;
  }
  cursorY += 1.5;

  // Saldo Awal Kegiatan (hanya tampil jika > 0)
  if (payload.saldoAwal > 0) {
    doc.setFillColor(246, 248, 245);
    doc.setDrawColor(224, 229, 223);
    doc.roundedRect(14, cursorY, contentWidth, 9.5, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(86, 102, 95);
    doc.text('Saldo Awal Kegiatan', 18, cursorY + 6.1);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 35, 30);
    doc.text(pdfText(formatRupiah(payload.saldoAwal)), pageWidth - 18, cursorY + 6.1, {
      align: 'right',
    });
    cursorY += 14;
  }

  const getLastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY;

  if (payload.days.length === 0) {
    doc.setFillColor(250, 251, 249);
    doc.setDrawColor(224, 229, 223);
    doc.roundedRect(14, cursorY, contentWidth, 16, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(86, 102, 95);
    doc.text('Belum ada transaksi pemasukan atau pengeluaran untuk kegiatan ini.', pageWidth / 2, cursorY + 9.5, {
      align: 'center',
    });
    cursorY += 22;
  } else {
    for (const day of payload.days) {
      if (cursorY > 235) {
        doc.addPage();
        cursorY = 20;
      }

      // Header Tanggal
      doc.setFillColor(238, 243, 238);
      doc.setDrawColor(208, 218, 208);
      doc.rect(14, cursorY, contentWidth, 8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(14, 59, 46);
      doc.text(pdfText(formatTanggalPanjang(day.tanggal)), 18, cursorY + 5.4);
      cursorY += 10;

      // Tabel Pemasukan Harian (jika ada)
      if (day.pemasukan.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(21, 128, 61);
        doc.text('PEMASUKAN', 14, cursorY);
        cursorY += 1.8;

        autoTable(doc, {
          startY: cursorY,
          head: [
            [
              { content: 'No', styles: { halign: 'center' } },
              { content: 'Sumber Pemasukan', styles: { halign: 'left' } },
              { content: 'Jumlah', styles: { halign: 'right' } },
            ],
          ],
          body: day.pemasukan.map((item, idx) => [
            { content: String(idx + 1), styles: { halign: 'center' } },
            {
              content: pdfText(item.keterangan ? `${item.uraian} (${item.keterangan})` : item.uraian),
              styles: { halign: 'left' },
            },
            { content: pdfText(formatRupiah(item.jumlah)), styles: { halign: 'right' } },
          ]),
          foot: [
            [
              {
                content: pdfText(`Total Pemasukan ${formatTanggal(day.tanggal)}`),
                colSpan: 2,
                styles: {
                  halign: 'right',
                  fontStyle: 'bold',
                  textColor: [21, 128, 61],
                  fillColor: [242, 246, 242],
                },
              },
              {
                content: pdfText(formatRupiah(day.totalMasuk)),
                styles: {
                  halign: 'right',
                  fontStyle: 'bold',
                  textColor: [21, 128, 61],
                  fillColor: [242, 246, 242],
                },
              },
            ],
          ],
          showFoot: 'lastPage',
          theme: 'grid',
          styles: {
            fontSize: 8.2,
            cellPadding: 2.3,
            textColor: [23, 35, 30],
            lineColor: [224, 229, 223],
            lineWidth: 0.2,
            valign: 'middle',
          },
          headStyles: {
            fillColor: [21, 128, 61],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8,
          },
          columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            2: { cellWidth: 38, halign: 'right' },
          },
          alternateRowStyles: { fillColor: [250, 251, 249] },
          margin: { left: 14, right: 14 },
        });
        cursorY = getLastY() + 4;
      }

      // Tabel Pengeluaran Harian (jika ada)
      if (day.pengeluaran.length > 0) {
        if (cursorY > 248) {
          doc.addPage();
          cursorY = 20;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(185, 28, 28);
        doc.text('PENGELUARAN', 14, cursorY);
        cursorY += 1.8;

        autoTable(doc, {
          startY: cursorY,
          head: [
            [
              { content: 'No', styles: { halign: 'center' } },
              { content: 'Keperluan', styles: { halign: 'left' } },
              { content: 'Jumlah', styles: { halign: 'right' } },
            ],
          ],
          body: day.pengeluaran.map((item, idx) => [
            { content: String(idx + 1), styles: { halign: 'center' } },
            {
              content: pdfText(item.keterangan ? `${item.uraian} (${item.keterangan})` : item.uraian),
              styles: { halign: 'left' },
            },
            { content: pdfText(formatRupiah(item.jumlah)), styles: { halign: 'right' } },
          ]),
          foot: [
            [
              {
                content: pdfText(`Total Pengeluaran ${formatTanggal(day.tanggal)}`),
                colSpan: 2,
                styles: {
                  halign: 'right',
                  fontStyle: 'bold',
                  textColor: [185, 28, 28],
                  fillColor: [248, 243, 243],
                },
              },
              {
                content: pdfText(formatRupiah(day.totalKeluar)),
                styles: {
                  halign: 'right',
                  fontStyle: 'bold',
                  textColor: [185, 28, 28],
                  fillColor: [248, 243, 243],
                },
              },
            ],
          ],
          showFoot: 'lastPage',
          theme: 'grid',
          styles: {
            fontSize: 8.2,
            cellPadding: 2.3,
            textColor: [23, 35, 30],
            lineColor: [224, 229, 223],
            lineWidth: 0.2,
            valign: 'middle',
          },
          headStyles: {
            fillColor: [185, 28, 28],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8,
          },
          columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            2: { cellWidth: 38, halign: 'right' },
          },
          alternateRowStyles: { fillColor: [250, 251, 249] },
          margin: { left: 14, right: 14 },
        });
        cursorY = getLastY() + 3;
      }

      // Baris Total & Sisa Saldo per tanggal
      if (cursorY > 268) {
        doc.addPage();
        cursorY = 20;
      }
      doc.setFillColor(248, 250, 247);
      doc.setDrawColor(210, 218, 210);
      doc.rect(14, cursorY, contentWidth, 8.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(14, 59, 46);
      const daySummaryLeft = [
        day.totalMasuk > 0 ? `Masuk: ${pdfText(formatRupiah(day.totalMasuk))}` : '',
        day.totalKeluar > 0 ? `Keluar: ${pdfText(formatRupiah(day.totalKeluar))}` : '',
      ]
        .filter(Boolean)
        .join('   |   ');
      doc.text(daySummaryLeft, 18, cursorY + 5.4);
      doc.text(
        pdfText(`Sisa s.d. ${formatTanggal(day.tanggal)}: ${formatRupiah(day.saldoSampaiHariIni)}`),
        pageWidth - 18,
        cursorY + 5.4,
        { align: 'right' },
      );

      cursorY += 13;
    }
  }

  // Ringkasan Total Keseluruhan + SISA SALDO AKHIR (TEBAL, PALING BAWAH)
  if (cursorY > 232) {
    doc.addPage();
    cursorY = 22;
  }

  const hasMasuk = payload.totalPemasukan > 0;
  const hasKeluar = payload.totalPengeluaran > 0;
  if (hasMasuk || hasKeluar) {
    const rowH = 9.5;
    doc.setFillColor(248, 250, 247);
    doc.setDrawColor(210, 218, 210);
    doc.rect(14, cursorY, contentWidth, rowH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);

    if (hasMasuk && hasKeluar) {
      doc.setDrawColor(224, 229, 223);
      doc.line(pageWidth / 2, cursorY, pageWidth / 2, cursorY + rowH);
      doc.setTextColor(21, 128, 61);
      doc.text('Total Pemasukan', 18, cursorY + 6.1);
      doc.text(pdfText(formatRupiah(payload.totalPemasukan)), pageWidth / 2 - 4, cursorY + 6.1, {
        align: 'right',
      });
      doc.setTextColor(185, 28, 28);
      doc.text('Total Pengeluaran', pageWidth / 2 + 4, cursorY + 6.1);
      doc.text(pdfText(formatRupiah(payload.totalPengeluaran)), pageWidth - 18, cursorY + 6.1, {
        align: 'right',
      });
    } else if (hasMasuk) {
      doc.setTextColor(21, 128, 61);
      doc.text('Total Pemasukan', 18, cursorY + 6.1);
      doc.text(pdfText(formatRupiah(payload.totalPemasukan)), pageWidth - 18, cursorY + 6.1, {
        align: 'right',
      });
    } else {
      doc.setTextColor(185, 28, 28);
      doc.text('Total Pengeluaran', 18, cursorY + 6.1);
      doc.text(pdfText(formatRupiah(payload.totalPengeluaran)), pageWidth - 18, cursorY + 6.1, {
        align: 'right',
      });
    }
    cursorY += rowH;
  }

  // Baris paling bawah: SISA SALDO AKHIR dicetak TEBAL
  doc.setFillColor(14, 59, 46);
  doc.rect(14, cursorY, contentWidth, 13, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(255, 255, 255);
  doc.text('SISA SALDO AKHIR', 18, cursorY + 8.3);
  doc.setTextColor(229, 205, 138);
  doc.text(pdfText(formatRupiah(payload.sisaSaldoAkhir)), pageWidth - 18, cursorY + 8.3, {
    align: 'right',
  });
  cursorY += 13;

  // Area tanda tangan (nama dulu baru garis bawah)
  const sigY = cursorY + 14 > 252 ? (doc.addPage(), 28) : cursorY + 14;
  doc.setFontSize(9);
  doc.setTextColor(23, 35, 30);

  const colW = contentWidth / 3;
  const signers = [
    { role: 'Mengetahui,', name: payload.namaMengetahui || '( ............................ )' },
    {
      role: payload.penanggungJawab ? 'Penanggung Jawab,' : 'Ketua / Pengurus,',
      name: payload.penanggungJawab || payload.namaKetua || '( ............................ )',
    },
    { role: 'Bendahara,', name: payload.namaBendahara || '( ............................ )' },
  ];

  signers.forEach((sg, i) => {
    const cx = 14 + colW * i + colW / 2;
    const nameStr = pdfText(sg.name);
    doc.setFont('helvetica', 'normal');
    doc.text(sg.role, cx, sigY, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text(nameStr, cx, sigY + 22, { align: 'center' });
    const halfLineW = Math.max(22, Math.min(colW / 2 - 4, doc.getTextWidth(nameStr) / 2 + 2));
    doc.setDrawColor(160, 170, 165);
    doc.line(cx - halfLineW, sigY + 23.6, cx + halfLineW, sigY + 23.6);
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 130, 125);
    doc.text(
      pdfText(`Laporan Kegiatan Mandiri · Dicetak ${formatTanggal(getTodayISO())}`),
      14,
      290,
    );
    doc.text(`Halaman ${p} / ${pageCount}`, pageWidth - 14, 290, { align: 'right' });
  }

  const cleanTitle = payload.namaKegiatan.replace(/[^a-zA-Z0-9]+/g, '_');
  doc.save(`Laporan_Kegiatan_${cleanTitle}_${getTodayISO()}.pdf`);
}

export interface PeriodeBungaPdfRow {
  anggotaNama: string;
  pinjamanWajib: number;
  pinjamanBebas: number;
  bungaWajib: number;
  bungaBebas: number;
  totalPembayaran: number;
}

export interface PeriodeBungaPdfPayload {
  namaOrganisasi: string;
  subjudul: string;
  namaPeriode: string;
  tanggalRahina: string;
  rows: PeriodeBungaPdfRow[];
  namaKetua: string;
  namaBendahara: string;
  namaMengetahui: string;
}

export async function exportPeriodeBungaPDF(payload: PeriodeBungaPdfPayload) {
  const logoDataUrl = await loadLogoDataUrl();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const contentWidth = pageWidth - marginX * 2;

  const rowCount = payload.rows.length;
  const tableFontSize = rowCount > 42 ? 6.5 : rowCount > 30 ? 7.0 : 7.5;
  const headFontSize = rowCount > 42 ? 6.8 : 7.2;
  const padY = rowCount > 42 ? 0.9 : rowCount > 30 ? 1.2 : 1.8;
  const padX = 1.5;

  // Header strip hijau tua & emas (ringkas agar muat 1 halaman portrait)
  doc.setFillColor(14, 59, 46);
  doc.rect(0, 0, pageWidth, 23, 'F');
  doc.setFillColor(184, 144, 56);
  doc.rect(0, 23, pageWidth, 1.3, 'F');

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(marginX, 3, 17, 17, 2.2, 2.2, 'F');
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX + 1, 4, 15, 15);
    } catch {
      // Abaikan jika gagal menyisipkan gambar
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfText(payload.namaOrganisasi.toUpperCase()), pageWidth / 2 + (logoDataUrl ? 6 : 0), 10, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(235, 222, 185);
  doc.text(pdfText(payload.subjudul), pageWidth / 2 + (logoDataUrl ? 6 : 0), 16, {
    align: 'center',
  });

  // Judul & informasi periode
  doc.setTextColor(23, 35, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Daftar Pembayaran Bunga', marginX, 31);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(86, 102, 95);
  doc.text(pdfText(`Periode: ${payload.namaPeriode}`), marginX, 36);
  doc.text(pdfText(`Tanggal Cetak: ${formatTanggalPanjang(getTodayISO())}`), pageWidth - marginX, 36, {
    align: 'right',
  });
  doc.text(
    pdfText(`Rahina Anggarkasih Julungwangi: ${formatTanggal(payload.tanggalRahina)}`),
    marginX,
    40.5,
  );

  const totalPinjamanWajib = payload.rows.reduce((sum, r) => sum + r.pinjamanWajib, 0);
  const totalPinjamanBebas = payload.rows.reduce((sum, r) => sum + r.pinjamanBebas, 0);
  const totalBungaWajib = payload.rows.reduce((sum, r) => sum + r.bungaWajib, 0);
  const totalBungaBebas = payload.rows.reduce((sum, r) => sum + r.bungaBebas, 0);
  const totalPembayaran = payload.rows.reduce((sum, r) => sum + r.totalPembayaran, 0);

  const bodyRows =
    payload.rows.length > 0
      ? payload.rows.map((r, idx) => [
          { content: String(idx + 1), styles: { halign: 'center' as const } },
          { content: pdfText(r.anggotaNama), styles: { halign: 'left' as const } },
          {
            content: r.pinjamanWajib > 0 ? pdfText(formatRupiah(r.pinjamanWajib)) : '-',
            styles: { halign: 'right' as const },
          },
          {
            content: r.pinjamanBebas > 0 ? pdfText(formatRupiah(r.pinjamanBebas)) : '-',
            styles: { halign: 'right' as const },
          },
          {
            content: r.bungaWajib > 0 ? pdfText(formatRupiah(r.bungaWajib)) : '-',
            styles: { halign: 'right' as const },
          },
          {
            content: r.bungaBebas > 0 ? pdfText(formatRupiah(r.bungaBebas)) : '-',
            styles: { halign: 'right' as const },
          },
          {
            content: pdfText(formatRupiah(r.totalPembayaran)),
            styles: { halign: 'right' as const, fontStyle: 'bold' as const },
          },
        ])
      : [
          [
            {
              content: 'Belum ada tagihan bunga pada periode ini.',
              colSpan: 7,
              styles: {
                halign: 'center' as const,
                textColor: [86, 102, 95] as [number, number, number],
              },
            },
          ],
        ];

  const footCellStyle = {
    halign: 'right' as const,
    fontStyle: 'bold' as const,
    fontSize: tableFontSize,
    textColor: [14, 59, 46] as [number, number, number],
    fillColor: [242, 246, 242] as [number, number, number],
  };

  autoTable(doc, {
    startY: 44.5,
    head: [
      [
        { content: 'No', styles: { halign: 'center' } },
        { content: 'Nama Anggota', styles: { halign: 'left' } },
        { content: 'Pinjaman\nWajib', styles: { halign: 'right' } },
        { content: 'Pinjaman\nBebas', styles: { halign: 'right' } },
        { content: 'Bunga\nWajib', styles: { halign: 'right' } },
        { content: 'Bunga\nBebas', styles: { halign: 'right' } },
        { content: 'Total\nPembayaran', styles: { halign: 'right' } },
      ],
    ],
    body: bodyRows,
    foot:
      payload.rows.length > 0
        ? [
            [
              {
                content: 'TOTAL',
                colSpan: 2,
                styles: footCellStyle,
              },
              {
                content: pdfText(formatRupiah(totalPinjamanWajib)),
                styles: footCellStyle,
              },
              {
                content: pdfText(formatRupiah(totalPinjamanBebas)),
                styles: footCellStyle,
              },
              {
                content: pdfText(formatRupiah(totalBungaWajib)),
                styles: footCellStyle,
              },
              {
                content: pdfText(formatRupiah(totalBungaBebas)),
                styles: footCellStyle,
              },
              {
                content: pdfText(formatRupiah(totalPembayaran)),
                styles: footCellStyle,
              },
            ],
          ]
        : undefined,
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      fontSize: tableFontSize,
      cellPadding: { top: padY, right: padX, bottom: padY, left: padX },
      textColor: [23, 35, 30],
      lineColor: [224, 229, 223],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [14, 59, 46],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: headFontSize,
      cellPadding: { top: 2, right: padX, bottom: 2, left: padX },
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      2: { cellWidth: 26, halign: 'right' },
      3: { cellWidth: 26, halign: 'right' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 24, halign: 'right' },
      6: { cellWidth: 28, halign: 'right' },
    },
    alternateRowStyles: { fillColor: [250, 251, 249] },
    margin: { left: marginX, right: marginX, bottom: 12 },
  });

  const lastY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 80;

  // Area tanda tangan (nama dulu baru garis bawah, diupayakan tetap di halaman 1)
  const sigGap = rowCount > 35 ? 7 : 10;
  const sigNameOffset = rowCount > 35 ? 16 : 19;
  const sigBlockHeight = sigNameOffset + 5;
  const sigY =
    lastY + sigGap + sigBlockHeight > pageHeight - 10
      ? (doc.addPage(), 26)
      : lastY + sigGap;
  doc.setFontSize(8.2);
  doc.setTextColor(23, 35, 30);

  const colW = contentWidth / 3;
  const signers = [
    { role: 'Mengetahui,', name: payload.namaMengetahui || '( ............................ )' },
    { role: 'Ketua / Pengurus,', name: payload.namaKetua || '( ............................ )' },
    { role: 'Bendahara,', name: payload.namaBendahara || '( ............................ )' },
  ];

  signers.forEach((sg, i) => {
    const cx = marginX + colW * i + colW / 2;
    const nameStr = pdfText(sg.name);
    doc.setFont('helvetica', 'normal');
    doc.text(sg.role, cx, sigY, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text(nameStr, cx, sigY + sigNameOffset, { align: 'center' });
    const halfLineW = Math.max(20, Math.min(colW / 2 - 4, doc.getTextWidth(nameStr) / 2 + 2));
    doc.setDrawColor(160, 170, 165);
    doc.line(cx - halfLineW, sigY + sigNameOffset + 1.5, cx + halfLineW, sigY + sigNameOffset + 1.5);
  });

  // Footer halaman
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 130, 125);
    doc.text(
      pdfText(`Dicetak pada ${formatTanggal(getTodayISO())} · Keuangan Keluarga Arya Wang Bang Pinatih`),
      marginX,
      pageHeight - 6,
    );
    doc.text(`Halaman ${p} / ${pageCount}`, pageWidth - marginX, pageHeight - 6, { align: 'right' });
  }

  const cleanName = payload.namaPeriode.replace(/[^a-zA-Z0-9]+/g, '_');
  doc.save(`Pembayaran_Bunga_${cleanName}_${getTodayISO()}.pdf`);
}

