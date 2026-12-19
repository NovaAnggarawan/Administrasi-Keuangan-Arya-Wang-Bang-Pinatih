import { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface GuideModalProps {
  open: boolean;
  isIOS: boolean;
  onClose: () => void;
}

function InstallGuideModal({ open, isIOS, onClose }: GuideModalProps) {
  if (!open) return null;
  return (
    <div
      className="no-print fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-[#E0E5DF] rounded-xl w-full max-w-sm shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EEF1ED] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="Kas Pinatih"
              className="w-8 h-8 rounded-lg border border-[#E0E5DF] object-contain bg-white"
            />
            <h3 className="text-sm font-bold text-[#0E3B2E]">Pasang Aplikasi Kas Pinatih</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#56665F] hover:text-[#17231E] p-1 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs text-[#17231E] leading-relaxed">
          {isIOS ? (
            <>
              <p className="text-[#56665F]">
                Untuk memasang di <strong>iPhone / iPad</strong> (Safari):
              </p>
              <ol className="space-y-2 list-decimal list-inside">
                <li>
                  Ketuk ikon{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0E3B2E]">
                    <Share className="w-3.5 h-3.5" /> Bagikan (Share)
                  </span>{' '}
                  di bagian bawah/atas Safari.
                </li>
                <li>
                  Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong> (Add to Home
                  Screen).
                </li>
                <li>
                  Ketuk <strong>Tambah</strong> di pojok kanan atas.
                </li>
              </ol>
            </>
          ) : (
            <>
              <p className="text-[#56665F]">
                Pasang aplikasi ini agar tampil layar penuh seperti aplikasi asli di HP maupun
                laptop:
              </p>
              <ul className="space-y-2 list-disc list-inside">
                <li>
                  <strong>HP Android (Chrome/Edge):</strong> ketuk menu titik tiga (⋮) lalu pilih{' '}
                  <strong>Tambahkan ke layar utama / Instal aplikasi</strong>.
                </li>
                <li>
                  <strong>Laptop (Chrome/Edge):</strong> klik ikon <strong>Instal</strong> di ujung
                  kanan kolom alamat browser.
                </li>
              </ul>
            </>
          )}
        </div>

        <div className="px-5 py-3 bg-[#F6F8F5] border-t border-[#E0E5DF] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] cursor-pointer"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header' | 'login';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  if (variant === 'sidebar') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#B89038] text-white text-xs font-semibold hover:bg-[#9E792D] transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Pasang Aplikasi
        </button>
        <InstallGuideModal open={showGuide} isIOS={isIOS} onClose={() => setShowGuide(false)} />
      </>
    );
  }

  if (variant === 'login') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#C8A24A] bg-[#FAF7EE] text-[#0E3B2E] text-xs font-semibold hover:bg-[#F3ECD6] transition-colors cursor-pointer"
        >
          <Smartphone className="w-4 h-4 text-[#967326]" />
          Pasang Aplikasi di HP / Laptop
        </button>
        <InstallGuideModal open={showGuide} isIOS={isIOS} onClose={() => setShowGuide(false)} />
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] transition-colors cursor-pointer whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden xs:inline sm:inline">Pasang</span>
      </button>
      <InstallGuideModal open={showGuide} isIOS={isIOS} onClose={() => setShowGuide(false)} />
    </>
  );
}

/**
 * Spanduk otomatis saat link dibuka di browser HP atau laptop (belum terpasang).
 */
export function PWAInstallBanner() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || dismissed) return null;

  const shouldShow = isInstallable || isIOS;
  if (!shouldShow) return null;

  const handleInstall = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <div className="no-print fixed bottom-3 left-3 right-3 sm:left-auto sm:right-5 sm:bottom-5 sm:max-w-sm z-40 safe-bottom">
        <div className="bg-white border border-[#C8A24A] rounded-xl shadow-lg p-3.5 flex items-center gap-3">
          <img
            src="/pwa-192x192.png"
            alt="Kas Pinatih"
            className="w-11 h-11 rounded-lg border border-[#E0E5DF] object-contain bg-white shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#0E3B2E] truncate">
              Pasang Kas Pinatih
            </p>
            <p className="text-[11px] text-[#56665F] leading-snug mt-0.5">
              {isInstallable
                ? 'Akses cepat layar penuh di HP atau laptop Anda.'
                : 'Tambahkan ke layar utama iPhone / iPad Anda.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleInstall}
            className="px-3 py-2 rounded-lg bg-[#0E3B2E] text-white text-xs font-semibold hover:bg-[#14503F] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Pasang
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="p-1 text-[#73837C] hover:text-[#17231E] shrink-0 cursor-pointer"
            aria-label="Tutup pemberitahuan pasang aplikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <InstallGuideModal open={showGuide} isIOS={isIOS} onClose={() => setShowGuide(false)} />
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed top-16 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-lg bg-[#967326] text-white text-xs font-medium shadow-lg flex items-center gap-2 whitespace-nowrap">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      Mode Offline — menampilkan data tersimpan.
    </div>
  );
}
