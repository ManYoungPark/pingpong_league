// v2/app/src/components/tournament/ScoreInputModal.tsx
// 오픈대회 & 동호회 리그 공용 원터치 세트 스코어 입력 모달

import { Trophy, X } from 'lucide-react';
import { CO_CHAMPION_SCORE } from '../../core/engine/types';

export interface ScoreModalTarget {
  kind: 'group' | 'bracket';
  key: string;
  title: string;
  p1Label: string;
  p2Label: string;
  isFinal?: boolean;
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

        {/* 결승전 전용: 시간 종료 등으로 경기 미진행 시 공동우승 원터치 처리 */}
        {modal.isFinal && (
          <div className="mt-3 pt-3 border-t border-dashed border-slate-200">
            <button
              type="button"
              onClick={() => onApply(CO_CHAMPION_SCORE, CO_CHAMPION_SCORE)}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-500 hover:to-yellow-500 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-1.5 shadow-sm transition"
            >
              <Trophy className="w-4 h-4 text-amber-900" />
              공동우승 처리 ({modal.p1Label} · {modal.p2Label})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
