// v2/app/src/components/club/ClubShareQrModal.tsx
// 동호회 실시간 관전 QR 코드 & 카카오톡 공유 링크 복사 모달 (index.html QR 모달 계승)

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Copy, Check, QrCode } from 'lucide-react';

interface ClubShareQrModalProps {
  open: boolean;
  clubName: string;
  shareUrl: string;
  onClose: () => void;
}

export function ClubShareQrModal({ open, clubName, shareUrl, onClose }: ClubShareQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !shareUrl) return;
    let cancelled = false;
    void QRCode.toDataURL(shareUrl, {
      width: 260,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, shareUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('아래 관전 링크를 복사해 주세요:', shareUrl);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl border border-emerald-200 shadow-2xl w-full max-w-sm overflow-hidden text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-50 to-teal-50 border-b border-emerald-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-black text-emerald-950">실시간 관전 QR 코드</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-2.5 rounded-lg border border-emerald-200 bg-white text-emerald-800 text-xs font-black inline-flex items-center gap-1"
          >
            닫기 <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-3.5">
          <div className="text-xs font-black text-slate-700">🏠 {clubName} 실시간 리그 보드</div>

          <div className="p-3 rounded-2xl bg-white border-2 border-slate-200 shadow-sm inline-flex items-center justify-center min-w-[232px] min-h-[232px]">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="실시간 관전 QR 코드" className="w-56 h-56 block" />
            ) : (
              <span className="text-xs font-bold text-slate-400">QR 생성 중...</span>
            )}
          </div>

          <div className="px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-black text-emerald-800">
            📷 스마트폰 카메라로 비추면 로그인 없이 바로 관전!
          </div>

          <div className="w-full flex items-center gap-1.5">
            <input
              type="text"
              readOnly
              value={shareUrl}
              className="flex-1 h-9 px-2.5 rounded-xl border border-slate-300 bg-slate-50 text-[11px] font-mono font-bold text-slate-600 outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1 shrink-0 transition"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" /> 복사됨
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> 링크 복사
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
