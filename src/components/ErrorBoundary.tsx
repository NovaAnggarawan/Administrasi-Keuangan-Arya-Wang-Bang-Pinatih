import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let msg = error.message || 'Terjadi kesalahan sistem.';
    try {
      const parsed = JSON.parse(msg);
      if (parsed?.error) {
        if (String(parsed.error).includes('Quota exceeded')) {
          msg =
            'Kuota harian database Firestore telah tercapai. Kuota akan diperbarui kembali besok (tengah malam waktu Pasifik).';
        } else if (String(parsed.error).includes('Missing or insufficient permissions')) {
          msg = `Akses ditolak (${parsed.operationType || 'operasi'} pada ${parsed.path || 'data'}). Pastikan akun Anda memiliki hak akses Admin/Bendahara.`;
        } else {
          msg = String(parsed.error);
        }
      }
    } catch {
      // plain error string
    }
    return { hasError: true, message: msg };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8F5] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E0E5DF] rounded-xl p-8 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-[#FEF2F2] flex items-center justify-center text-[#B91C1C] mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="font-display text-2xl font-bold text-[#0E3B2E] mb-2">
              Terjadi Kendala
            </h2>
            <p className="text-sm text-[#56665F] mb-6 leading-relaxed">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
