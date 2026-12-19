import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../firebase';
import { PWAInstallBanner, PWAInstallButton } from './PWAInstallPrompt';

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
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err);

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('');
      } else if (code === 'auth/popup-blocked') {
        setError(
          'Jendela login Google diblokir oleh browser (auth/popup-blocked). Izinkan popup untuk situs ini atau buka aplikasi di tab baru, lalu coba masuk kembali.',
        );
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setError(
          `Domain ini belum diizinkan di Firebase Authentication (auth/unauthorized-domain). Tambahkan domain "${host}" di Firebase Console → Authentication → Settings → Authorized domains.`,
        );
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          'Metode masuk Google belum diaktifkan di Firebase Console (auth/operation-not-allowed). Aktifkan Google Sign-In pada menu Authentication → Sign-in method.',
        );
      } else if (code === 'auth/network-request-failed') {
        setError(
          'Koneksi jaringan gagal saat menghubungi Google (auth/network-request-failed). Periksa koneksi internet Anda lalu coba kembali.',
        );
      } else if (code === 'auth/configuration-not-found') {
        setError(
          'Konfigurasi Firebase Authentication belum selesai (auth/configuration-not-found). Pastikan proyek Firebase sudah mengaktifkan Authentication.',
        );
      } else {
        setError(
          `Gagal masuk dengan Google${code ? ` (${code})` : ''}. ${rawMsg || 'Silakan coba kembali.'}`,
        );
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
          <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-[#C8A24A]/80 bg-white p-1.5 mb-6 shadow-lg flex items-center justify-center">
            {!emblemFailed ? (
              <img
                src="/assets/aistudio/image_b992239c.png"
                alt="Lambang Arya Wang Bang Pinatih"
                onError={() => setEmblemFailed(true)}
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="font-display text-2xl font-bold text-[#0E3B2E]">AP</span>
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
            <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#C8A24A]/70 bg-white p-0.5 shrink-0 flex items-center justify-center">
              {!emblemFailed ? (
                <img
                  src="/assets/aistudio/image_b992239c.png"
                  alt="Lambang Keluarga Arya Wang Bang Pinatih"
                  onError={() => setEmblemFailed(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-display text-lg font-bold text-[#0E3B2E]">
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

          <PWAInstallButton variant="login" />

          {error && (
            <div className="mt-4 p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] leading-relaxed space-y-2 break-words">
              <p>{error}</p>
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block font-semibold underline hover:text-[#7F1D1D]"
              >
                Buka aplikasi di tab baru
              </a>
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
      <PWAInstallBanner />
    </div>
  );
}
