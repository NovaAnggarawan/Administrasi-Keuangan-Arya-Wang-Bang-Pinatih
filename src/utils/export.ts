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
  namaKetua: string;
  namaBendahara: string;
  namaMengetahui: string;
  ringkasanTambahan?: Array<{ label: string; value: string }>;
}

export function exportReportPDF(payload: PdfReportPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header strip hijau tua & emas
  doc.setFillColor(14, 59, 46);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(184, 144, 56);
  doc.rect(0, 26, pageWidth, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(payload.namaOrganisasi.toUpperCase(), pageWidth / 2, 11, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(235, 222, 185);
  doc.text(payload.subjudul, pageWidth / 2, 17.5, { align: 'center' });

  // Judul & periode
  doc.setTextColor(23, 35, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(payload.judulLaporan, 14, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(86, 102, 95);
  doc.text(`Periode: ${payload.periodeLabel}`, 14, 42);
  doc.text(`Tanggal Cetak: ${formatTanggalPanjang(getTodayISO())}`, pageWidth - 14, 42, {
    align: 'right',
  });

  // Kotak ringkasan keuangan
  const boxY = 48;
  const boxW = (pageWidth - 28 - 9) / 4;
  const summaries = [
    { label: 'Saldo Awal', value: formatRupiah(payload.saldoAwal) },
    { label: 'Total Pemasukan', value: formatRupiah(payload.totalPemasukan) },
    { label: 'Total Pengeluaran', value: formatRupiah(payload.totalPengeluaran) },
    { label: 'Saldo Akhir', value: formatRupiah(payload.saldoAkhir) },
  ];

  summaries.forEach((s, idx) => {
    const x = 14 + idx * (boxW + 3);
    doc.setFillColor(246, 248, 245);
    doc.setDrawColor(224, 229, 223);
    doc.roundedRect(x, boxY, boxW, 16, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(86, 102, 95);
    doc.text(s.label, x + 3, boxY + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(idx === 3 ? 14 : 23, idx === 3 ? 59 : 35, idx === 3 ? 46 : 30);
    doc.text(s.value, x + 3, boxY + 12.5);
  });

  let startY = boxY + 22;

  if (payload.ringkasanTambahan && payload.ringkasanTambahan.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(86, 102, 95);
    const line = payload.ringkasanTambahan.map((r) => `${r.label}: ${r.value}`).join('   |   ');
    doc.text(line, 14, startY);
    startY += 6;
  }

  autoTable(doc, {
    startY,
    head: [payload.columns],
    body: payload.rows.length > 0 ? payload.rows : [['—', 'Tidak ada transaksi pada periode ini']],
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.6,
      textColor: [23, 35, 30],
      lineColor: [224, 229, 223],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [14, 59, 46],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [250, 251, 249],
    },
    margin: { left: 14, right: 14 },
  });

  // Area tanda tangan (Ketua/Pengurus, Bendahara, Mengetahui)
  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || startY + 20) + 14;
  const sigY = finalY > 245 ? (doc.addPage(), 28) : finalY;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(23, 35, 30);

  const colW = (pageWidth - 28) / 3;
  const signers = [
    { role: 'Mengetahui,', name: payload.namaMengetahui || '( ............................ )' },
    { role: 'Ketua / Pengurus,', name: payload.namaKetua || '( ............................ )' },
    { role: 'Bendahara,', name: payload.namaBendahara || '( ............................ )' },
  ];

  signers.forEach((sg, i) => {
    const cx = 14 + colW * i + colW / 2;
    doc.text(sg.role, cx, sigY, { align: 'center' });
    doc.text(sg.name, cx, sigY + 22, { align: 'center' });
    doc.setDrawColor(160, 170, 165);
    doc.line(cx - 24, sigY + 18.5, cx + 24, sigY + 18.5);
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(120, 130, 125);
    doc.text(
      `Dicetak pada ${formatTanggal(getTodayISO())} · Keuangan Keluarga Arya Wang Bang Pinatih`,
      14,
      290,
    );
    doc.text(`Halaman ${p} / ${pageCount}`, pageWidth - 14, 290, { align: 'right' });
  }

  const cleanTitle = payload.judulLaporan.replace(/[^a-zA-Z0-9]+/g, '_');
  doc.save(`${cleanTitle}_${getTodayISO()}.pdf`);
}
