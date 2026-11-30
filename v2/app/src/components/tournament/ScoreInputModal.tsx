// v2/app/src/components/tournament/ScoreInputModal.tsx
// 오픈대회 & 동호회 리그 공용 원터치 세트 스코어 입력 모달

import { X } from 'lucide-react';

export interface ScoreModalTarget {
  kind: 'group' | 'bracket';
  key: string;
  title: string;
  p1Label: string;
  p2Label: string;
}

const DEFAULT_BEST_OF_5: { label: string; s1: number; s2: number }[] = [
  { label: '3 - 0', s1: 3, s2: 0 },
  { label: '3 - 1', s1: 3, s2: 1 },
  { label: '3 - 2', s1: 3, s2: 2 },
  { label: '0 - 3', s1: 0, s2: 3 },
  { label: '1 - 3', s1: 1, s2: 3 },
  { label: '2 - 3', s1: 2, s2: 3 },
];

interface ScoreInputModalProps {
  modal: ScoreModalTarget | null;
  onClose: () => void;
  onApply: (s1: number, s2: number) => void;
}

export function ScoreInputModal({ modal, onClose, onApply }: ScoreInputModalProps) {
  if (!modal) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-1">
          <span className="text-xs font-extrabold text-blue-600">{modal.title}</span>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        <h3 className="text-lg font-black text-slate-900 mb-3">
          {modal.p1Label} vs {modal.p2Label}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {DEFAULT_BEST_OF_5.map((opt) => (
            <button
              key={opt.label}
              onClick={() => onApply(opt.s1, opt.s2)}
              className="h-12 rounded-xl border-2 border-slate-200 hover:border-blue-600 hover:bg-blue-50 font-black text-sm text-slate-800"
            >
              {opt.s1 > opt.s2 ? `${modal.p1Label} 승` : `${modal.p2Label} 승`} ({opt.label})
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
