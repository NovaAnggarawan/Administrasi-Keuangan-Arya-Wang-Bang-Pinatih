const NUMBER_FORMATTER = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const BULAN_INDO = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const BULAN_INDO_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = NUMBER_FORMATTER.format(Math.abs(safe));
  return safe < 0 ? `-Rp\u00A0${formatted}` : `Rp\u00A0${formatted}`;
}

export function formatRupiahSpaced(amount: number): string {
  return formatRupiah(amount);
}

export function formatNumber(amount: number): string {
  return NUMBER_FORMATTER.format(Number.isFinite(amount) ? Math.round(amount) : 0);
}

export function formatTanggal(dateStr?: string | null): string {
  if (!dateStr || dateStr.length < 10) return '—';
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return dateStr;
  return `${d} ${BULAN_INDO[m - 1]} ${y}`;
}

export function formatTanggalPanjang(dateStr?: string | null): string {
  if (!dateStr || dateStr.length < 10) return '—';
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return dateStr;
  return `${d} ${BULAN_INDO_PANJANG[m - 1]} ${y}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}-${ts}-${rand}`;
}

export function generateNextMemberNumber(existingNumbers: string[]): string {
  let maxNum = 0;
  for (const num of existingNumbers) {
    const match = num.match(/(\d+)$/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (parsed > maxNum) maxNum = parsed;
    }
  }
  return `AWBP-${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateLoanCode(prefix: 'PW' | 'PB', existing: number | string[]): string {
  const year = new Date().getFullYear();
  if (typeof existing === 'number') {
    return `${prefix}-${year}-${String(existing + 1).padStart(3, '0')}`;
  }
  let maxNum = 0;
  for (const code of existing) {
    const match = (code || '').match(/(\d+)$/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (parsed > maxNum) maxNum = parsed;
    }
  }
  return `${prefix}-${year}-${String(maxNum + 1).padStart(3, '0')}`;
}

export function clampStr(val: string, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

export function parseNonNegativeInt(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  }
  const cleaned = raw.replace(/[^0-9]/g, '');
  const val = parseInt(cleaned || '0', 10);
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${BULAN_INDO[m - 1]} ${String(y).slice(2)}`;
}

/**
 * Mengurutkan anggota berdasarkan kode data anggota (nomorAnggota) secara alami
 * sehingga sesuai urutan paling tua / urutan pada menu Data Anggota.
 */
export function compareMemberCode(
  codeA?: string,
  codeB?: string,
  nameA = '',
  nameB = '',
): number {
  const a = (codeA || '').trim();
  const b = (codeB || '').trim();
  if (a && !b) return -1;
  if (!a && b) return 1;
  if (a && b) {
    const cmp = a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' });
    if (cmp !== 0) return cmp;
  }
  return nameA.localeCompare(nameB, 'id', { sensitivity: 'base' });
}

