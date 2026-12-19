import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  LoanType,
  PinjamanBebas,
  PinjamanWajib,
  TagihanBunga,
} from '../types';
import { calculatePeriodInterest, getLoanBreakdown } from '../utils/finance';
import { commitPaymentTransaction } from '../services/firestoreService';
import { formatRupiah, formatTanggal, getTodayISO, parseNonNegativeInt } from '../utils/format';

export type PaymentMode = 'BAYAR_BUNGA' | 'BAYAR_POKOK' | 'PELUNASAN' | 'GABUNGAN';

interface PaymentModalProps {
  open: boolean;
  initialMode: PaymentMode;
  targetLoan?: { loan: PinjamanWajib | PinjamanBebas; loanType: LoanType } | null;
  anggotaId?: string;
  anggotaNama?: string;
  allWajib: PinjamanWajib[];
  allBebas: PinjamanBebas[];
  allTagihan: TagihanBunga[];
  latestPeriodeId?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function PaymentModal({
  open,
  initialMode,
  targetLoan,
  anggotaId,
  anggotaNama,
  allWajib,
  allBebas,
  allTagihan,
  latestPeriodeId,
  onClose,
  onSuccess,
}: PaymentModalProps) {
  const [mode, setMode] = useState<PaymentMode>(initialMode);
  const [tanggal, setTanggal] = useState(getTodayISO());
  const [nominalBungaInput, setNominalBungaInput] = useState('');
  const [nominalPokokInput, setNominalPokokInput] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Untuk pembayaran gabungan (semua pinjaman aktif anggota)
  const resolvedAnggotaId = targetLoan?.loan.anggotaId || anggotaId || '';
  const resolvedAnggotaNama = targetLoan?.loan.anggotaNama || anggotaNama || '';

  const memberWajib = useMemo(
    () =>
      allWajib.filter(
        (p) => p.anggotaId === resolvedAnggotaId && (p.status !== 'LUNAS' || p.sisaPokok > 0),
      ),
    [allWajib, resolvedAnggotaId],
  );
  const memberBebas = useMemo(
    () =>
      allBebas.filter(
        (p) => p.anggotaId === resolvedAnggotaId && (p.status !== 'LUNAS' || p.sisaPokok > 0),
      ),
    [allBebas, resolvedAnggotaId],
  );

  const singleBreakdown = useMemo(() => {
    if (!targetLoan) return null;
    return getLoanBreakdown(targetLoan.loan, targetLoan.loanType, allTagihan, latestPeriodeId);
  }, [targetLoan, allTagihan, latestPeriodeId]);

  const combinedRows = useMemo(() => {
    const rows: Array<ReturnType<typeof getLoanBreakdown>> = [];
    for (const w of memberWajib) {
      rows.push(getLoanBreakdown(w, 'WAJIB', allTagihan, latestPeriodeId));
    }
    for (const b of memberBebas) {
      rows.push(getLoanBreakdown(b, 'BEBAS', allTagihan, latestPeriodeId));
    }
    return rows;
  }, [memberWajib, memberBebas, allTagihan, latestPeriodeId]);

  const [combinedInputs, setCombinedInputs] = useState<
    Record<string, { pokok: string; bunga: string }>
  >({});

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setTanggal(getTodayISO());
    setKeterangan('');
    setError('');

    if (singleBreakdown) {
      setNominalBungaInput(
        singleBreakdown.totalBungaBelumBayar > 0
          ? String(singleBreakdown.totalBungaBelumBayar)
          : '',
      );
      setNominalPokokInput(
        initialMode === 'PELUNASAN' ? String(singleBreakdown.sisaPokok) : '',
      );
    }

    const nextMap: Record<string, { pokok: string; bunga: string }> = {};
    for (const r of combinedRows) {
      nextMap[r.loanId] = {
        pokok: '0',
        bunga: String(r.totalBungaBelumBayar),
      };
    }
    setCombinedInputs(nextMap);
  }, [open, initialMode, singleBreakdown?.loanId, combinedRows.length]);

  if (!open) return null;

  const canSwitchCombined = memberWajib.length + memberBebas.length > 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!tanggal) {
      setError('Tanggal pembayaran wajib diisi.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'GABUNGAN') {
        const items = combinedRows.map((row) => {
          const loan =
            row.loanType === 'WAJIB'
              ? memberWajib.find((w) => w.id === row.loanId)!
              : memberBebas.find((b) => b.id === row.loanId)!;
          const inp = combinedInputs[row.loanId] || { pokok: '0', bunga: '0' };
          const p = parseNonNegativeInt(inp.pokok);
          const b = parseNonNegativeInt(inp.bunga);
          if (p > row.sisaPokok) {
            throw new Error(
              `Pokok bayar untuk ${row.kodePinjaman} melebihi sisa pokok ${formatRupiah(row.sisaPokok)}.`,
            );
          }
          if (row.totalBungaBelumBayar > 0 && b > row.totalBungaBelumBayar) {
            throw new Error(
              `Bunga bayar untuk ${row.kodePinjaman} melebihi total tagihan bunga ${formatRupiah(row.totalBungaBelumBayar)}.`,
            );
          }
          return {
            loan,
            loanType: row.loanType,
            bayarPokok: p,
            bayarBunga: b,
            unpaidTagihan: row.tagihanBelumBayar,
          };
        });

        const res = await commitPaymentTransaction({
          tanggal,
          anggotaId: resolvedAnggotaId,
          anggotaNama: resolvedAnggotaNama,
          jenisTransaksi: 'GABUNGAN',
          keterangan:
            keterangan ||
            'Pembayaran gabungan pinjaman wajib & bebas (pembukuan pokok dan bunga dipisahkan)',
          items,
        });
        onSuccess(
          `Pembayaran gabungan ${res.kodeTransaksi} berhasil dicatat (${formatRupiah(res.totalBayar)}).`,
        );
        onClose();
        return;
      }

      if (!targetLoan || !singleBreakdown) {
        setError('Data pinjaman tidak ditemukan.');
        setBusy(false);
        return;
      }

      if (mode === 'BAYAR_BUNGA') {
        const bAmt = parseNonNegativeInt(nominalBungaInput);
        if (bAmt <= 0) {
          setError('Masukkan nominal pembayaran bunga yang valid (> Rp0).');
          setBusy(false);
          return;
        }
        if (
          singleBreakdown.totalBungaBelumBayar > 0 &&
          bAmt > singleBreakdown.totalBungaBelumBayar
        ) {
          setError(
            `Nominal melebihi total tagihan bunga belum dibayar (${formatRupiah(singleBreakdown.totalBungaBelumBayar)}).`,
          );
          setBusy(false);
          return;
        }
        const res = await commitPaymentTransaction({
          tanggal,
          anggotaId: resolvedAnggotaId,
          anggotaNama: resolvedAnggotaNama,
          jenisTransaksi: 'BAYAR_BUNGA',
          keterangan: keterangan || `Pembayaran bunga ${targetLoan.loan.kodePinjaman}`,
          items: [
            {
              loan: targetLoan.loan,
              loanType: targetLoan.loanType,
              bayarPokok: 0,
              bayarBunga: bAmt,
              unpaidTagihan: singleBreakdown.tagihanBelumBayar,
            },
          ],
        });
        onSuccess(
          `Pembayaran bunga ${res.kodeTransaksi} sebesar ${formatRupiah(bAmt)} berhasil dicatat. Pokok pinjaman tetap aktif.`,
        );
        onClose();
      } else if (mode === 'BAYAR_POKOK') {
        const pAmt = parseNonNegativeInt(nominalPokokInput);
        if (pAmt <= 0) {
          setError('Masukkan nominal pengembalian pokok yang valid (> Rp0).');
          setBusy(false);
          return;
        }
        if (pAmt > singleBreakdown.sisaPokok) {
          setError(
            `Nominal melebihi sisa pokok pinjaman (${formatRupiah(singleBreakdown.sisaPokok)}).`,
          );
          setBusy(false);
          return;
        }
        if (pAmt === singleBreakdown.sisaPokok && singleBreakdown.totalBungaBelumBayar > 0) {
          setError(
            `Untuk mengembalikan seluruh sisa pokok, seluruh bunga jatuh tempo (${formatRupiah(singleBreakdown.totalBungaBelumBayar)}) wajib diselesaikan. Gunakan tab Pelunasan Seluruhnya.`,
          );
          setBusy(false);
          return;
        }
        const res = await commitPaymentTransaction({
          tanggal,
          anggotaId: resolvedAnggotaId,
          anggotaNama: resolvedAnggotaNama,
          jenisTransaksi: 'BAYAR_POKOK',
          keterangan:
            keterangan || `Pengembalian sebagian pokok ${targetLoan.loan.kodePinjaman}`,
          items: [
            {
              loan: targetLoan.loan,
              loanType: targetLoan.loanType,
              bayarPokok: pAmt,
              bayarBunga: 0,
              unpaidTagihan: singleBreakdown.tagihanBelumBayar,
            },
          ],
        });
        onSuccess(
          `Pengembalian pokok ${res.kodeTransaksi} sebesar ${formatRupiah(pAmt)} dicatat. Bunga periode berikutnya otomatis dihitung dari sisa pokok baru.`,
        );
        onClose();
      } else if (mode === 'PELUNASAN') {
        const res = await commitPaymentTransaction({
          tanggal,
          anggotaId: resolvedAnggotaId,
          anggotaNama: resolvedAnggotaNama,
          jenisTransaksi: 'PELUNASAN',
          keterangan: keterangan || `Pelunasan seluruhnya ${targetLoan.loan.kodePinjaman}`,
          items: [
            {
              loan: targetLoan.loan,
              loanType: targetLoan.loanType,
              bayarPokok: singleBreakdown.sisaPokok,
              bayarBunga: singleBreakdown.totalBungaBelumBayar,
              unpaidTagihan: singleBreakdown.tagihanBelumBayar,
              markLunas: true,
            },
          ],
        });
        onSuccess(
          `Pelunasan ${targetLoan.loan.kodePinjaman} selesai (${formatRupiah(res.totalBayar)}). Status pinjaman berubah menjadi LUNAS.`,
        );
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi pembayaran.');
    } finally {
      setBusy(false);
    }
  };

  const combinedTotalPokok = combinedRows.reduce(
    (a, r) => a + parseNonNegativeInt(combinedInputs[r.loanId]?.pokok || '0'),
    0,
  );
  const combinedTotalBunga = combinedRows.reduce(
    (a, r) => a + parseNonNegativeInt(combinedInputs[r.loanId]?.bunga || '0'),
    0,
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white border border-[#E0E5DF] rounded-xl shadow-xl overflow-hidden my-auto">
        <div className="flex items-start justify-between px-6 py-5 bg-[#0E3B2E] text-white">
          <div>
            <h3 className="font-display text-2xl font-bold leading-tight">
              Catat Pembayaran Pinjaman
            </h3>
            <p className="text-xs text-[#E5CD8A] mt-1">
              {resolvedAnggotaNama}
              {targetLoan ? ` · ${targetLoan.loan.kodePinjaman} (${targetLoan.loanType})` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Selector Tabs */}
        <div className="px-6 pt-4 pb-2 border-b border-[#E0E5DF] bg-[#F6F8F5] flex flex-wrap gap-1.5">
          {targetLoan && (
            <>
              <button
                type="button"
                onClick={() => setMode('BAYAR_BUNGA')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'BAYAR_BUNGA'
                    ? 'bg-[#0E3B2E] text-white'
                    : 'bg-white text-[#17231E] border border-[#D9E0D9] hover:bg-[#EDF2EC]'
                }`}
              >
                Bayar Bunga
              </button>
              <button
                type="button"
                onClick={() => setMode('BAYAR_POKOK')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'BAYAR_POKOK'
                    ? 'bg-[#0E3B2E] text-white'
                    : 'bg-white text-[#17231E] border border-[#D9E0D9] hover:bg-[#EDF2EC]'
                }`}
              >
                Bayar Pokok
              </button>
              <button
                type="button"
                onClick={() => setMode('PELUNASAN')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'PELUNASAN'
                    ? 'bg-[#967326] text-white'
                    : 'bg-white text-[#17231E] border border-[#D9E0D9] hover:bg-[#EDF2EC]'
                }`}
              >
                Pelunasan Seluruhnya
              </button>
            </>
          )}
          {canSwitchCombined && (
            <button
              type="button"
              onClick={() => setMode('GABUNGAN')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'GABUNGAN'
                  ? 'bg-[#0E3B2E] text-white'
                  : 'bg-white text-[#17231E] border border-[#D9E0D9] hover:bg-[#EDF2EC]'
              }`}
            >
              Gabungan Wajib + Bebas
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {mode !== 'GABUNGAN' && singleBreakdown && (
            <div className="rounded-lg border border-[#E0E5DF] bg-[#F8FAF7] p-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[#56665F]">Sisa Pokok Pinjaman</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#17231E] tabular-nums">
                  {formatRupiah(singleBreakdown.sisaPokok)}
                </p>
              </div>
              <div>
                <p className="text-[#56665F]">Bunga Jatuh Tempo</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#B45309] tabular-nums">
                  {formatRupiah(singleBreakdown.bungaPeriodeBerjalan)}
                </p>
              </div>
              <div>
                <p className="text-[#56665F]">Tunggakan Sebelumnya</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#B91C1C] tabular-nums">
                  {formatRupiah(singleBreakdown.tunggakanBungaSebelumnya)}
                </p>
              </div>
            </div>
          )}

          {mode === 'BAYAR_BUNGA' && singleBreakdown && (() => {
            const estimasiBunga = calculatePeriodInterest(
              singleBreakdown.sisaPokok,
              singleBreakdown.sukuBungaPersen || 15,
            );
            const noGeneratedBill = singleBreakdown.totalBungaBelumBayar === 0;
            return (
              <div className="space-y-3">
                {noGeneratedBill ? (
                  <div className="p-3.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-2">
                    <p>
                      Belum ada tagihan periode aktif untuk pinjaman ini (biasanya karena pinjaman
                      belum disinkronkan di menu <strong>Pembayaran Bunga</strong> atau belum
                      berjalan 6 bulan dari tanggal pinjaman). Anda tetap bisa mencatat pembayaran
                      bunga manual di bawah ini.
                    </p>
                    {estimasiBunga > 0 && (
                      <button
                        type="button"
                        onClick={() => setNominalBungaInput(String(estimasiBunga))}
                        className="px-2.5 py-1 rounded bg-[#92400E] text-white text-[11px] font-semibold hover:bg-[#78350F] cursor-pointer"
                      >
                        Isi estimasi {singleBreakdown.sukuBungaPersen || 15}% ({formatRupiah(estimasiBunga)})
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="text-xs text-[#56665F]">
                      Total tagihan bunga belum lunas:{' '}
                      <strong className="font-mono text-[#17231E] tabular-nums">
                        {formatRupiah(singleBreakdown.totalBungaBelumBayar)}
                      </strong>
                      . Pembayaran bunga <strong>tidak mengurangi pokok pinjaman</strong> dan dicatat
                      terpisah di kas masuk sebagai pendapatan bunga.
                    </div>
                    <div className="max-h-36 overflow-y-auto border border-[#E0E5DF] rounded-lg divide-y divide-[#EEF1ED]">
                      {singleBreakdown.tagihanBelumBayar.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium text-[#17231E]">{t.periodeNama}</span>
                            <span className="text-[#56665F] ml-2">
                              Jatuh tempo {formatTanggal(t.tanggalRahina)}
                            </span>
                          </div>
                          <span className="font-mono font-semibold text-[#17231E] tabular-nums">
                            {formatRupiah(t.sisaBunga)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#17231E] mb-1.5">
                    Nominal Pembayaran Bunga (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={noGeneratedBill ? undefined : singleBreakdown.totalBungaBelumBayar}
                    value={nominalBungaInput}
                    onChange={(e) => setNominalBungaInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#CFD8D0] text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                    placeholder={
                      estimasiBunga > 0
                        ? `Contoh: ${estimasiBunga}`
                        : 'Masukkan nominal bunga'
                    }
                  />
                </div>
              </div>
            );
          })()}

          {mode === 'BAYAR_POKOK' && singleBreakdown && (
            <div className="space-y-3">
              {singleBreakdown.totalBungaBelumBayar > 0 && (
                <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                  Pinjaman ini masih memiliki tagihan bunga belum dibayar sebesar{' '}
                  <strong className="font-mono tabular-nums">
                    {formatRupiah(singleBreakdown.totalBungaBelumBayar)}
                  </strong>
                  . Untuk melunasi seluruh pokok pinjaman, gunakan tab{' '}
                  <strong>Pelunasan Seluruhnya</strong>.
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#17231E] mb-1.5">
                  Nominal Pengembalian Pokok (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  max={singleBreakdown.sisaPokok}
                  value={nominalPokokInput}
                  onChange={(e) => setNominalPokokInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#CFD8D0] text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
                  placeholder="Contoh: 500000"
                />
                <p className="mt-1.5 text-xs text-[#56665F]">
                  Sisa pokok baru setelah pembayaran:{' '}
                  <strong className="font-mono text-[#0E3B2E] tabular-nums">
                    {formatRupiah(
                      Math.max(0, singleBreakdown.sisaPokok - parseNonNegativeInt(nominalPokokInput)),
                    )}
                  </strong>
                  . Bunga periode berikutnya dihitung 15% dari sisa pokok baru ini.
                </p>
              </div>
            </div>
          )}

          {mode === 'PELUNASAN' && singleBreakdown && (
            <div className="rounded-lg border border-[#DFD2AE] bg-[#FBF9F2] p-4 space-y-2.5 text-sm">
              <p className="text-xs font-semibold text-[#7E601D]">
                Rincian Pelunasan Seluruhnya ({singleBreakdown.kodePinjaman})
              </p>
              <div className="flex justify-between text-[#17231E]">
                <span>Sisa Pokok Pinjaman</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(singleBreakdown.sisaPokok)}
                </span>
              </div>
              <div className="flex justify-between text-[#17231E]">
                <span>Bunga Periode Berjalan (Jatuh Tempo)</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(singleBreakdown.bungaPeriodeBerjalan)}
                </span>
              </div>
              <div className="flex justify-between text-[#17231E]">
                <span>Tunggakan Bunga Periode Sebelumnya</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(singleBreakdown.tunggakanBungaSebelumnya)}
                </span>
              </div>
              <div className="pt-2.5 border-t border-[#E5D7B2] flex justify-between font-bold text-[#0E3B2E] text-base">
                <span>Total Pelunasan</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(singleBreakdown.totalPelunasan)}
                </span>
              </div>
              <p className="text-xs text-[#6B5A32] pt-1">
                Setelah dikonfirmasi, pengembalian pokok dan penerimaan bunga dicatat terpisah di
                Kas Masuk, status pinjaman menjadi <strong>LUNAS</strong>, dan data tetap disimpan
                untuk arsip pemeriksaan keluarga.
              </p>
            </div>
          )}

          {mode === 'GABUNGAN' && (
            <div className="space-y-3">
              <p className="text-xs text-[#56665F]">
                Gabungkan pembayaran Pinjaman Wajib dan Pinjaman Bebas dalam satu bukti transaksi.
                Sistem tetap memisahkan pos <strong>Pokok</strong> dan <strong>Bunga</strong> di
                pembukuan Kas Masuk.
              </p>
              <div className="max-h-60 overflow-y-auto border border-[#E0E5DF] rounded-lg divide-y divide-[#EEF1ED]">
                {combinedRows.map((row) => {
                  const inp = combinedInputs[row.loanId] || { pokok: '0', bunga: '0' };
                  const estimasiBunga = calculatePeriodInterest(
                    row.sisaPokok,
                    row.sukuBungaPersen || 15,
                  );
                  const noGeneratedBill = row.totalBungaBelumBayar === 0;
                  return (
                    <div key={row.loanId} className="p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-semibold text-[#17231E]">
                            {row.kodePinjaman}
                          </span>
                          <span className="text-xs text-[#56665F] ml-2">
                            {row.loanType === 'WAJIB' ? 'Pinjaman Wajib' : 'Pinjaman Bebas'} · Sisa
                            pokok {formatRupiah(row.sisaPokok)}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-[#B45309] tabular-nums">
                          {noGeneratedBill
                            ? 'Tagihan periode: Rp 0'
                            : `Bunga: ${formatRupiah(row.totalBungaBelumBayar)}`}
                        </span>
                      </div>
                      {noGeneratedBill && estimasiBunga > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 text-[11px] text-[#92400E]">
                          <span>
                            Belum ada tagihan periode aktif. Estimasi{' '}
                            {row.sukuBungaPersen || 15}%: <strong>{formatRupiah(estimasiBunga)}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCombinedInputs((prev) => ({
                                ...prev,
                                [row.loanId]: { ...inp, bunga: String(estimasiBunga) },
                              }))
                            }
                            className="px-2 py-0.5 rounded bg-[#92400E] text-white font-semibold hover:bg-[#78350F] cursor-pointer whitespace-nowrap"
                          >
                            Isi {formatRupiah(estimasiBunga)}
                          </button>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-[#56665F] mb-1">
                            Bayar Pokok (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={row.sisaPokok}
                            value={inp.pokok}
                            onChange={(e) =>
                              setCombinedInputs((prev) => ({
                                ...prev,
                                [row.loanId]: { ...inp, pokok: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded border border-[#CFD8D0] text-xs font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#56665F] mb-1">
                            Bayar Bunga (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={noGeneratedBill ? undefined : row.totalBungaBelumBayar}
                            value={inp.bunga}
                            onChange={(e) =>
                              setCombinedInputs((prev) => ({
                                ...prev,
                                [row.loanId]: { ...inp, bunga: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded border border-[#CFD8D0] text-xs font-mono tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="rounded-lg bg-[#F6F8F5] border border-[#E0E5DF] px-4 py-3 flex items-center justify-between text-xs">
                <span>
                  Pokok: <strong className="font-mono">{formatRupiah(combinedTotalPokok)}</strong> ·
                  Bunga: <strong className="font-mono">{formatRupiah(combinedTotalBunga)}</strong>
                </span>
                <span className="text-sm font-bold text-[#0E3B2E] font-mono tabular-nums">
                  Total: {formatRupiah(combinedTotalPokok + combinedTotalBunga)}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1.5">
                Tanggal Pembayaran
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                required
                className="w-full px-3.5 py-2 rounded-lg border border-[#CFD8D0] text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#17231E] mb-1.5">
                Keterangan (Opsional)
              </label>
              <input
                type="text"
                maxLength={400}
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Mis. Transfer BCA / Tunai"
                className="w-full px-3.5 py-2 rounded-lg border border-[#CFD8D0] text-sm focus:outline-none focus:ring-2 focus:ring-[#0E3B2E]"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E0E5DF]">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-[#17231E] bg-white border border-[#D4DCD4] rounded-lg hover:bg-[#F2F5F1] transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0E3B2E] rounded-lg hover:bg-[#14503F] transition-colors cursor-pointer disabled:opacity-50"
            >
              {busy
                ? 'Menyimpan...'
                : mode === 'PELUNASAN'
                  ? 'Konfirmasi Pelunasan'
                  : 'Simpan Pembayaran'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
