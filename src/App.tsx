import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  Wallet,
  HandCoins,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  signOutUser,
  testConnection,
} from './firebase';
import {
  Anggota,
  AppDataState,
  DEFAULT_PENGATURAN,
  KasKeluar,
  KasMasuk,
  LoanType,
  MenuId,
  Pembayaran,
  Pengaturan,
  PeriodePembayaran,
  PinjamanBebas,
  PinjamanWajib,
  RiwayatTransaksi,
  TagihanBunga,
  UserProfile,
} from './types';
import { ensureUserProfile, loadDemoData } from './services/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { PaymentModal, PaymentMode } from './components/PaymentModal';
import { OfflineIndicator, PWAInstallBanner, PWAInstallButton } from './components/PWAInstallPrompt';
import { DashboardView } from './components/views/DashboardView';
import { AnggotaView } from './components/views/AnggotaView';
import { PinjamanWajibView } from './components/views/PinjamanWajibView';
import { PinjamanBebasView } from './components/views/PinjamanBebasView';
import { PeriodeView } from './components/views/PeriodeView';
import { KasMasukView } from './components/views/KasMasukView';
import { KasKeluarView } from './components/views/KasKeluarView';
import { LaporanView } from './components/views/LaporanView';
import { LaporanKegiatanView } from './components/views/LaporanKegiatanView';
import { RiwayatView } from './components/views/RiwayatView';
import { PengaturanView } from './components/views/PengaturanView';

const NAV_ITEMS: Array<{ id: MenuId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'anggota', label: 'Data Anggota', icon: Users },
  { id: 'pinjaman_wajib', label: 'Pinjaman Wajib', icon: Wallet },
  { id: 'pinjaman_bebas', label: 'Pinjaman Bebas', icon: HandCoins },
  { id: 'periode', label: 'Pembayaran Bunga', icon: CalendarDays },
  { id: 'kas_masuk', label: 'Kas Masuk', icon: ArrowDownCircle },
  { id: 'kas_keluar', label: 'Kas Keluar', icon: ArrowUpCircle },
  { id: 'laporan', label: 'Laporan Keuangan', icon: FileText },
  { id: 'laporan_kegiatan', label: 'Laporan Kegiatan', icon: ClipboardList },
  { id: 'riwayat', label: 'Riwayat Transaksi', icon: History },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
];

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeMenu, setActiveMenu] = useState<MenuId>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);
  const toastTimer = useRef<number | null>(null);

  // Payment Modal State
  const [payModal, setPayModal] = useState<{
    open: boolean;
    mode: PaymentMode;
    targetLoan: { loan: PinjamanWajib | PinjamanBebas; loanType: LoanType } | null;
    anggotaId?: string;
    anggotaNama?: string;
  }>({ open: false, mode: 'BAYAR_BUNGA', targetLoan: null });

  // Live Firestore collections
  const [anggota, setAnggota] = useState<Anggota[]>([]);
  const [pinjamanWajib, setPinjamanWajib] = useState<PinjamanWajib[]>([]);
  const [pinjamanBebas, setPinjamanBebas] = useState<PinjamanBebas[]>([]);
  const [periode, setPeriode] = useState<PeriodePembayaran[]>([]);
  const [tagihan, setTagihan] = useState<TagihanBunga[]>([]);
  const [pembayaran, setPembayaran] = useState<Pembayaran[]>([]);
  const [kasMasuk, setKasMasuk] = useState<KasMasuk[]>([]);
  const [kasKeluar, setKasKeluar] = useState<KasKeluar[]>([]);
  const [riwayat, setRiwayat] = useState<RiwayatTransaksi[]>([]);
  const [pengaturan, setPengaturan] = useState<Pengaturan>(DEFAULT_PENGATURAN);
  const [users, setUsers] = useState<UserProfile[]>([]);

  const notify = (msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  };

  // Startup connection check
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener & profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthError('');
      if (!user) {
        setProfile(null);
        setProfileReady(false);
        setAuthReady(true);
        return;
      }

      try {
        const p = await ensureUserProfile();
        setProfile(p);
        setProfileReady(true);
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat profil pengguna. Pastikan email Google Anda terverifikasi.',
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const isAdmin =
    profile?.role === 'ADMIN' ||
    (fbUser?.email === BOOTSTRAPPED_ADMIN_EMAIL && fbUser?.emailVerified === true);

  // Real-time Firestore listeners (strictly gated on authReady && profileReady)
  useEffect(() => {
    if (!authReady || !fbUser || !profileReady) return;

    const unsubs: Array<() => void> = [];

    const listenColl = <T,>(
      name: string,
      maxDocs: number,
      setter: (items: T[]) => void,
    ) => {
      const q = query(collection(db, name), limit(maxDocs));
      const u = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<T, 'id'>),
          })) as T[];
          setter(items);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, name);
        },
      );
      unsubs.push(u);
    };

    listenColl<Anggota>('anggota', 300, setAnggota);
    listenColl<PinjamanWajib>('pinjaman_wajib', 300, setPinjamanWajib);
    listenColl<PinjamanBebas>('pinjaman_bebas', 300, setPinjamanBebas);
    listenColl<PeriodePembayaran>('periode_pembayaran', 100, setPeriode);
    listenColl<TagihanBunga>('tagihan_bunga', 500, setTagihan);
    listenColl<Pembayaran>('pembayaran', 400, setPembayaran);
    listenColl<KasMasuk>('kas_masuk', 500, setKasMasuk);
    listenColl<KasKeluar>('kas_keluar', 500, setKasKeluar);
    listenColl<RiwayatTransaksi>('riwayat_transaksi', 300, (items) => {
      const sorted = [...items].sort((a, b) => {
        const cmp = b.tanggal.localeCompare(a.tanggal);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
      });
      setRiwayat(sorted);
    });

    // Pengaturan doc
    const uSettings = onSnapshot(
      doc(db, 'pengaturan', 'umum'),
      (snap) => {
        if (snap.exists()) {
          setPengaturan({ ...DEFAULT_PENGATURAN, ...(snap.data() as Pengaturan) });
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'pengaturan/umum'),
    );
    unsubs.push(uSettings);

    // Daftar user hanya untuk ADMIN
    if (isAdmin) {
      const uUsers = onSnapshot(
        query(collection(db, 'users'), limit(100)),
        (snap) => {
          setUsers(snap.docs.map((d) => d.data() as UserProfile));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'users'),
      );
      unsubs.push(uUsers);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, fbUser, profileReady, isAdmin]);

  const appData: AppDataState = useMemo(
    () => ({
      anggota,
      pinjamanWajib,
      pinjamanBebas,
      periode,
      tagihan,
      pembayaran,
      kasMasuk,
      kasKeluar,
      riwayat,
      pengaturan,
      users,
    }),
    [
      anggota,
      pinjamanWajib,
      pinjamanBebas,
      periode,
      tagihan,
      pembayaran,
      kasMasuk,
      kasKeluar,
      riwayat,
      pengaturan,
      users,
    ],
  );

  const latestPeriodId = useMemo(
    () => [...periode].sort((a, b) => b.tanggalRahina.localeCompare(a.tanggalRahina))[0]?.id,
    [periode],
  );

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      await loadDemoData();
      notify('Data demonstrasi berhasil dimuat. Dapat dihapus melalui menu Pengaturan.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat data demonstrasi.', 'error');
    } finally {
      setLoadingDemo(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8F5] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-2 border-[#0E3B2E] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-[#56665F]">Memuat Keuangan Keluarga...</p>
        </div>
      </div>
    );
  }

  if (!fbUser) {
    return <LoginScreen />;
  }

  if (!profileReady) {
    return (
      <div className="min-h-screen bg-[#F6F8F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E0E5DF] rounded-xl p-8 text-center space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#0E3B2E]">Menyiapkan Akun</h2>
          {authError ? (
            <>
              <p className="text-sm text-[#B91C1C]">{authError}</p>
              <button
                onClick={() => signOutUser()}
                className="px-4 py-2 rounded-lg bg-[#0E3B2E] text-white text-sm cursor-pointer"
              >
                Keluar
              </button>
            </>
          ) : (
            <div className="w-8 h-8 border-2 border-[#0E3B2E] border-t-transparent rounded-full animate-spin mx-auto" />
          )}
        </div>
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeMenu) || NAV_ITEMS[0];

  return (
    <div className="h-[100dvh] flex bg-[#F6F8F5] text-[#17231E] overflow-hidden print:h-auto print:overflow-visible">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/45 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Deep Forest Green Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-[264px] bg-[#0E3B2E] text-white flex flex-col transition-transform duration-200 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full overflow-hidden border border-[#C8A24A]/80 bg-white p-0.5 shrink-0 flex items-center justify-center shadow-sm">
              {!emblemFailed ? (
                <img
                  src="/assets/aistudio/image_b992239c.png"
                  alt="Lambang Arya Wang Bang Pinatih"
                  onError={() => setEmblemFailed(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="font-display text-sm font-bold text-[#0E3B2E]">AP</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="font-display text-lg font-bold leading-tight text-white truncate">
                Arya Wang Bang Pinatih
              </p>
              <p className="text-[11px] text-[#DFC88A] truncate">Keuangan Keluarga</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white/75 hover:text-white p-1 cursor-pointer"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveMenu(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white/12 text-[#F4E3B2]'
                    : 'text-white/80 hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D1AE5A]' : 'text-white/65'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5 safe-bottom">
          <div className="text-xs">
            <p className="font-medium text-white truncate">{profile?.displayName || fbUser.email}</p>
            <p className="text-[#DFC88A] truncate mt-0.5">
              {isAdmin ? 'Admin / Bendahara' : 'Pengurus / Pembaca'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-white/15 text-xs font-medium text-white/90 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden print:overflow-visible">
        {/* Top bar (clean compact header on phone, full on desktop) */}
        <header className="no-print shrink-0 sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#E0E5DF] px-3.5 sm:px-6 lg:px-8 h-[52px] sm:h-16 safe-top flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="lg:hidden w-8 h-8 rounded-full overflow-hidden border border-[#C8A24A]/80 bg-white p-0.5 shrink-0 flex items-center justify-center shadow-xs">
              {!emblemFailed ? (
                <img
                  src="/assets/aistudio/image_b992239c.png"
                  alt="Lambang Arya Wang Bang Pinatih"
                  onError={() => setEmblemFailed(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="font-display text-xs font-bold text-[#0E3B2E]">AP</span>
              )}
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0E3B2E] truncate whitespace-nowrap leading-none">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="sm:hidden">
              <PWAInstallButton variant="header" />
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden w-9 h-9 flex items-center justify-center text-[#0E3B2E] rounded-lg hover:bg-[#F2F5F1] active:bg-[#E7EDE7] cursor-pointer shrink-0"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="hidden sm:inline text-xs text-[#56665F] whitespace-nowrap">
              {isAdmin ? 'Mode Kelola (Admin/Bendahara)' : 'Mode Baca (Pengurus/Pembaca)'}
            </span>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 pt-3 pb-24 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto print:overflow-visible print:p-0">
          {/* Quick mobile sub-tabs for paired modules */}
          {(activeMenu === 'pinjaman_wajib' || activeMenu === 'pinjaman_bebas') && (
            <div className="no-print lg:hidden mb-3 grid grid-cols-2 gap-1 p-1 bg-[#E7ECE6] rounded-xl">
              <button
                type="button"
                onClick={() => setActiveMenu('pinjaman_wajib')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeMenu === 'pinjaman_wajib'
                    ? 'bg-white text-[#0E3B2E] shadow-xs'
                    : 'text-[#56665F]'
                }`}
              >
                Pinjaman Wajib
              </button>
              <button
                type="button"
                onClick={() => setActiveMenu('pinjaman_bebas')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeMenu === 'pinjaman_bebas'
                    ? 'bg-white text-[#0E3B2E] shadow-xs'
                    : 'text-[#56665F]'
                }`}
              >
                Pinjaman Bebas
              </button>
            </div>
          )}
          {(activeMenu === 'kas_masuk' || activeMenu === 'kas_keluar') && (
            <div className="no-print lg:hidden mb-3 grid grid-cols-2 gap-1 p-1 bg-[#E7ECE6] rounded-xl">
              <button
                type="button"
                onClick={() => setActiveMenu('kas_masuk')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeMenu === 'kas_masuk'
                    ? 'bg-white text-[#0E3B2E] shadow-xs'
                    : 'text-[#56665F]'
                }`}
              >
                Kas Masuk
              </button>
              <button
                type="button"
                onClick={() => setActiveMenu('kas_keluar')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeMenu === 'kas_keluar'
                    ? 'bg-white text-[#0E3B2E] shadow-xs'
                    : 'text-[#56665F]'
                }`}
              >
                Kas Keluar
              </button>
            </div>
          )}
          {(activeMenu === 'laporan' || activeMenu === 'laporan_kegiatan') && (
            <div className="no-print lg:hidden mb-3 grid grid-cols-2 gap-1 p-1 bg-[#E7ECE6] rounded-xl">
              <button
                type="button"
                onClick={() => setActiveMenu('laporan')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeMenu === 'laporan'
                    ? 'bg-white text-[#0E3B2E] shadow-xs'
                    : 'text-[#56665F]'
                }`}
              >
                Lap. Keuangan
              </button>
              <button
                type="button"
                onClick={() => setActiveMenu('laporan_kegiatan')}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeMenu === 'laporan_kegiatan'
                    ? 'bg-white text-[#0E3B2E] shadow-xs'
                    : 'text-[#56665F]'
                }`}
              >
                Lap. Kegiatan
              </button>
            </div>
          )}

          {activeMenu === 'dashboard' && (
            <DashboardView
              data={appData}
              isAdmin={isAdmin}
              onNavigate={setActiveMenu}
              onLoadDemo={handleLoadDemo}
              loadingDemo={loadingDemo}
            />
          )}
          {activeMenu === 'anggota' && (
            <AnggotaView
              data={appData}
              isAdmin={isAdmin}
              onNotify={notify}
              onOpenCombinedPayment={(anggotaId, anggotaNama) =>
                setPayModal({
                  open: true,
                  mode: 'GABUNGAN',
                  targetLoan: null,
                  anggotaId,
                  anggotaNama,
                })
              }
            />
          )}
          {activeMenu === 'pinjaman_wajib' && (
            <PinjamanWajibView
              data={appData}
              isAdmin={isAdmin}
              onNotify={notify}
              onOpenPayment={(loan, loanType, mode) =>
                setPayModal({
                  open: true,
                  mode,
                  targetLoan: { loan, loanType },
                })
              }
            />
          )}
          {activeMenu === 'pinjaman_bebas' && (
            <PinjamanBebasView
              data={appData}
              isAdmin={isAdmin}
              onNotify={notify}
              onOpenPayment={(loan, loanType, mode) =>
                setPayModal({
                  open: true,
                  mode,
                  targetLoan: { loan, loanType },
                })
              }
            />
          )}
          {activeMenu === 'periode' && (
            <PeriodeView
              data={appData}
              isAdmin={isAdmin}
              onNotify={notify}
              onOpenPayment={(loan, loanType, mode) =>
                setPayModal({
                  open: true,
                  mode,
                  targetLoan: { loan, loanType },
                })
              }
            />
          )}
          {activeMenu === 'kas_masuk' && (
            <KasMasukView data={appData} isAdmin={isAdmin} onNotify={notify} />
          )}
          {activeMenu === 'kas_keluar' && (
            <KasKeluarView data={appData} isAdmin={isAdmin} onNotify={notify} />
          )}
          {activeMenu === 'laporan' && <LaporanView data={appData} onNotify={notify} />}
          {activeMenu === 'laporan_kegiatan' && (
            <LaporanKegiatanView
              pengaturan={appData.pengaturan}
              isAdmin={isAdmin}
              onNotify={notify}
            />
          )}
          {activeMenu === 'riwayat' && (
            <RiwayatView data={appData} isAdmin={isAdmin} onNotify={notify} />
          )}
          {activeMenu === 'pengaturan' && (
            <PengaturanView
              data={appData}
              isAdmin={isAdmin}
              currentUid={fbUser.uid}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Unified Payment Modal */}
      <PaymentModal
        open={payModal.open}
        initialMode={payModal.mode}
        targetLoan={payModal.targetLoan}
        anggotaId={payModal.anggotaId}
        anggotaNama={payModal.anggotaNama}
        allWajib={pinjamanWajib}
        allBebas={pinjamanBebas}
        allTagihan={tagihan}
        latestPeriodeId={latestPeriodId}
        onClose={() => setPayModal((prev) => ({ ...prev, open: false }))}
        onSuccess={(msg) => notify(msg, 'success')}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`no-print fixed bottom-[72px] left-3 right-3 sm:left-auto sm:right-5 sm:bottom-5 z-50 sm:max-w-sm px-4 py-3 rounded-xl shadow-lg border text-xs font-medium flex items-start gap-2.5 ${
            toast.tone === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : 'bg-[#0E3B2E] border-[#0E3B2E] text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#E5CD8A]" />
          )}
          <span className="leading-relaxed">{toast.msg}</span>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi utama"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E0E5DF] safe-bottom"
      >
        <div className="grid grid-cols-5 h-[58px]">
          {[
            { id: 'dashboard' as const, label: 'Beranda', icon: LayoutDashboard, active: activeMenu === 'dashboard' },
            { id: 'periode' as const, label: 'Bunga', icon: CalendarDays, active: activeMenu === 'periode' },
            {
              id: 'pinjaman_wajib' as const,
              label: 'Pinjaman',
              icon: Wallet,
              active: activeMenu === 'pinjaman_wajib' || activeMenu === 'pinjaman_bebas',
            },
            {
              id: 'kas_masuk' as const,
              label: 'Kas',
              icon: ArrowDownCircle,
              active: activeMenu === 'kas_masuk' || activeMenu === 'kas_keluar',
            },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveMenu(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  tab.active ? 'text-[#0E3B2E]' : 'text-[#6B7A73] active:text-[#0E3B2E]'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-9 h-6 rounded-full transition-colors ${
                    tab.active ? 'bg-[#E9F1EC]' : ''
                  }`}
                >
                  <Icon className={`w-[18px] h-[18px] ${tab.active ? 'text-[#0E3B2E] stroke-[2.25]' : ''}`} />
                </span>
                <span className={`text-[10px] leading-none tracking-tight ${tab.active ? 'font-bold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              ['anggota', 'laporan', 'laporan_kegiatan', 'riwayat', 'pengaturan'].includes(activeMenu)
                ? 'text-[#0E3B2E]'
                : 'text-[#6B7A73] active:text-[#0E3B2E]'
            }`}
          >
            <span
              className={`flex items-center justify-center w-9 h-6 rounded-full transition-colors ${
                ['anggota', 'laporan', 'laporan_kegiatan', 'riwayat', 'pengaturan'].includes(activeMenu)
                  ? 'bg-[#E9F1EC]'
                  : ''
              }`}
            >
              <Menu className="w-[18px] h-[18px]" />
            </span>
            <span
              className={`text-[10px] leading-none tracking-tight ${
                ['anggota', 'laporan', 'laporan_kegiatan', 'riwayat', 'pengaturan'].includes(activeMenu)
                  ? 'font-bold'
                  : 'font-medium'
              }`}
            >
              Lainnya
            </span>
          </button>
        </div>
      </nav>

      {/* Automatic PWA Install Banner & Offline Indicator */}
      <PWAInstallBanner />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
