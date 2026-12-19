import { AlertCircle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  tone = 'danger',
  busy = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white border border-[#E0E5DF] rounded-xl overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${
                tone === 'danger'
                  ? 'bg-[#FEF2F2] text-[#B91C1C]'
                  : 'bg-[#EEF5F1] text-[#0E3B2E]'
              }`}
            >
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#17231E]">{title}</h3>
              <p className="mt-1 text-sm text-[#56665F] leading-relaxed">{description}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={busy}
            className="text-[#56665F] hover:text-[#17231E] p-1 rounded cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-[#F6F8F5] border-t border-[#E0E5DF]">
          <button
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-[#17231E] bg-white border border-[#D4DCD4] rounded-lg hover:bg-[#F2F5F1] transition-colors cursor-pointer whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
              tone === 'danger'
                ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                : 'bg-[#0E3B2E] hover:bg-[#14503F]'
            }`}
          >
            {busy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
