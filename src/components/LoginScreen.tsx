import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../firebase';

export function LoginScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [heroFailed, setHeroFailed] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);

  const handleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setError('Proses masuk dibatalkan atau gagal. Silakan coba kembali.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F6F8F5]">
      {/* Left heritage visual panel */}
      <div className="relative hidden lg:flex lg:col-span-7 bg-[#0E3B2E] overflow-hidden items-end">
        {!heroFailed ? (
          <img
            src="/src/assets/images/banner_balinese_courtyard_1797642242726.jpg"
            alt="Pelinggih dan pintu gerbang keluarga besar Arya Wang Bang Pinatih"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-75"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#09261E] via-[#0E3B2E] to-[#1D6853]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#09261E]/95 via-[#0E3B2E]/55 to-[#09261E]/25" />

        <div className="relative z-10 p-12 max-w-2xl">
          <div className="w-16 h-16 rounded-full overflow-hidden border border-[#C8A24A]/60 bg-[#0E3B2E] mb-6 shadow-lg flex items-center justify-center">
            {!emblemFailed ? (
              <img
                src="/src/assets/images/emblem_pinatih_1797642245226.jpg"
                alt="Lambang Padma Emas Arya Wang Bang Pinatih"
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display text-2xl font-bold text-[#D1AE5A]">AP</span>
            )}
          </div>
          <h1 className="font-display text-4xl xl:text-5xl font-bold text-white leading-[1.1] tracking-tight text-balance">
            Keuangan Keluarga Arya Wang Bang Pinatih
          </h1>
          <p className="mt-4 text-base text-[#E7ECE8] leading-relaxed max-w-xl">
            Sistem administrasi dan pembukuan keuangan keluarga yang tertib, transparan, dan
            saling menjaga kebersamaan antar semeton.
          </p>

          <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#DFC88A] tracking-wide">
            <span>Bunga Tetap 15% / 6 Bulan</span>
            <span aria-hidden="true">·</span>
            <span>Periode Rahina Anggarkasih Julungwangi</span>
            <span aria-hidden="true">·</span>
            <span>Pemisahan Pokok &amp; Bunga</span>
          </div>
        </div>
      </div>

      {/* Right clean authentication card */}
      <div className="lg:col-span-5 flex flex-col justify-center items-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-3.5 mb-8 lg:hidden">
            <div className="w-12 h-12 rounded-full overflow-hidden border border-[#C8A24A]/60 bg-[#0E3B2E] shrink-0">
              {!emblemFailed ? (
                <img
                  src="/src/assets/images/emblem_pinatih_1797642245226.jpg"
                  alt="Lambang Keluarga Arya Wang Bang Pinatih"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-display text-lg font-bold text-[#D1AE5A]">
                  AP
                </div>
              )}
            </div>
            <div>
              <p className="font-display text-xl font-bold text-[#0E3B2E] leading-tight">
                Arya Wang Bang Pinatih
              </p>
              <p className="text-xs text-[#56665F]">Pembukuan Keuangan Keluarga</p>
            </div>
          </div>

          <h2 className="font-display text-3xl font-bold text-[#0E3B2E]">Masuk ke Aplikasi</h2>
          <p className="mt-2 text-sm text-[#56665F] leading-relaxed">
            Gunakan akun Google terdaftar untuk mengakses pembukuan keluarga. Hak akses
            <strong> Admin/Bendahara</strong> dan <strong>Pengurus/Pembaca</strong> diatur
            otomatis demi keamanan data.
          </p>

          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="mt-8 w-full flex items-center justify-center gap-3 px-5 py-3.5 rounded-lg bg-[#0E3B2E] text-white text-sm font-medium hover:bg-[#14503F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B89038] focus-visible:ring-offset-2 disabled:opacity-60 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#FFFFFF"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
              />
            </svg>
            {loading ? 'Menghubungkan...' : 'Masuk dengan Google'}
          </button>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-[#E0E5DF] space-y-2.5 text-xs text-[#56665F]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#0E3B2E] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Seluruh transaksi tersimpan permanen di cloud dengan riwayat audit dan pemisahan
                ketat antara pengembalian pokok dan pendapatan bunga.
              </p>
            </div>
          </div>

          <p className="mt-10 text-xs text-[#73837C]">
            Keuangan Keluarga Arya Wang Bang Pinatih · Rahina Anggarkasih Julungwangi
          </p>
        </div>
      </div>
    </div>
  );
}
