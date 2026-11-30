// v2/app/src/components/club/HwatuDrawModal.tsx
// 기존 index.html의 🎴 고스톱(화투) 순차 조 뽑기 애니메이션 완벽 이식 + 실시간 조별 현황판 & 스킵 지원

import { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, CheckCircle2, X } from 'lucide-react';
import hwatu1 from '../../assets/hwatu/hwatu_1.png';
import hwatu2 from '../../assets/hwatu/hwatu_2.png';
import hwatu3 from '../../assets/hwatu/hwatu_3.png';
import hwatu4 from '../../assets/hwatu/hwatu_4.png';
import hwatu5 from '../../assets/hwatu/hwatu_5.png';
import type { RawEntry, RawGroup } from '../../core/tournamentEngine';

const HWATU_IMAGES = [hwatu1, hwatu2, hwatu3, hwatu4, hwatu5];

function getHwatuImg(groupNo: number): string {
  const idx = ((Math.max(1, groupNo) - 1) % HWATU_IMAGES.length + HWATU_IMAGES.length) % HWATU_IMAGES.length;
  return HWATU_IMAGES[idx];
}

export interface HwatuDrawSession {
  modeLabel: string;
  groups: RawGroup[];
  queue: { entry: RawEntry; targetGroupNo: number }[];
}

interface HwatuDrawModalProps {
  session: HwatuDrawSession | null;
  onComplete: (groups: RawGroup[], modeLabel: string) => void;
  onCancel: () => void;
}

export function HwatuDrawModal({ session, onComplete, onCancel }: HwatuDrawModalProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<'spinning' | 'revealed' | 'done'>('spinning');
  const [displayGroupNo, setDisplayGroupNo] = useState(1);
  const [cardTransform, setCardTransform] = useState('rotate(0deg) scale(1)');
  const [revealedCount, setRevealedCount] = useState(0);

  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => {
      window.clearInterval(id);
      window.clearTimeout(id);
    });
    timersRef.current = [];
  };

  // 새 추첨 세션 시작 시 상태 리셋
  useEffect(() => {
    clearTimers();
    if (!session || session.queue.length === 0) return;
    setCurrentIndex(0);
    setRevealedCount(0);
    setPhase('spinning');
    setDisplayGroupNo(1);
    setCardTransform('rotate(0deg) scale(1)');
    return () => clearTimers();
  }, [session]);

  // 현재 선수 화투패 스핀 -> 감속 -> 당첨 발표 -> 다음 선수 자동 진행
  useEffect(() => {
    if (!session || session.queue.length === 0) return;
    if (phase === 'done') return;
    if (currentIndex >= session.queue.length) {
      setPhase('done');
      return;
    }

    clearTimers();
    const item = session.queue[currentIndex];
    const groupCount = Math.max(1, session.groups.length);
    setPhase('spinning');

    let spinCount = 0;
    const fastSpins = 10 + Math.floor(Math.random() * 5); // 빠르게 10~14회
    const slowSpins = 3 + Math.floor(Math.random() * 2); // 감속 3~4회

    const revealResult = () => {
      setDisplayGroupNo(item.targetGroupNo);
      setCardTransform('rotate(0deg) scale(1.08)');
      setPhase('revealed');
      setRevealedCount((prev) => Math.max(prev, currentIndex + 1));

      if (currentIndex + 1 < session.queue.length) {
        const nextTimer = window.setTimeout(() => {
          setCurrentIndex((idx) => idx + 1);
        }, 720);
        timersRef.current.push(nextTimer);
      } else {
        const doneTimer = window.setTimeout(() => {
          setPhase('done');
        }, 550);
        timersRef.current.push(doneTimer);
      }
    };

    const runSlowStep = (step: number, count: number) => {
      if (step >= slowSpins) {
        revealResult();
        return;
      }
      const t = window.setTimeout(() => {
        const nextCount = count + 1;
        setDisplayGroupNo((nextCount % groupCount) + 1);
        setCardTransform(`rotate(${((Math.random() - 0.5) * 4).toFixed(1)}deg) scale(1.02)`);
        runSlowStep(step + 1, nextCount);
      }, 110 + step * 45);
      timersRef.current.push(t);
    };

    const fastInterval = window.setInterval(() => {
      spinCount++;
      setDisplayGroupNo((spinCount % groupCount) + 1);
      setCardTransform(
        `rotate(${((Math.random() - 0.5) * 12).toFixed(1)}deg) scale(${(
          1 +
          Math.random() * 0.05
        ).toFixed(2)})`
      );
      if (spinCount >= fastSpins) {
        window.clearInterval(fastInterval);
        runSlowStep(0, spinCount);
      }
    }, 55);
    timersRef.current.push(fastInterval);

    return () => clearTimers();
  }, [session, currentIndex]);

  // 현재까지 공개된 조별 현황
  const liveGroupsPreview = useMemo(() => {
    if (!session) return [];
    const map = new Map<number, RawEntry[]>();
    session.groups.forEach((g) => map.set(g.groupNo, []));
    const limit = phase === 'done' ? session.queue.length : revealedCount;
    for (let i = 0; i < limit; i++) {
      const q = session.queue[i];
      if (!q) continue;
      map.get(q.targetGroupNo)?.push(q.entry);
    }
    return session.groups.map((g) => ({
      groupNo: g.groupNo,
      entries: map.get(g.groupNo) || [],
    }));
  }, [session, revealedCount, phase]);

  if (!session || session.queue.length === 0) return null;

  const currentItem = session.queue[Math.min(currentIndex, session.queue.length - 1)];
  const isRevealedOrDone = phase === 'revealed' || phase === 'done';

  const handleSkipAll = () => {
    clearTimers();
    setRevealedCount(session.queue.length);
    setCurrentIndex(session.queue.length - 1);
    setDisplayGroupNo(session.queue[session.queue.length - 1].targetGroupNo);
    setCardTransform('rotate(0deg) scale(1.05)');
    setPhase('done');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-2xl rounded-3xl border border-rose-500/40 bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950 text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* 상단 바 */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg">🎴</span>
            <div className="min-w-0">
              <div className="text-sm md:text-base font-black truncate">
                고스톱 조 뽑기 ({session.modeLabel})
              </div>
              <div className="text-[11px] font-bold text-amber-300/90">
                {phase === 'done'
                  ? `🎉 전체 ${session.queue.length}명 조 배정 완료!`
                  : `${currentItem.entry.name} (${currentItem.entry.grade}) · ${currentIndex + 1} / ${session.queue.length}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {phase !== 'done' && (
              <button
                type="button"
                onClick={handleSkipAll}
                className="h-8 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-amber-300 text-xs font-black inline-flex items-center gap-1 transition"
              >
                <FastForward className="w-3.5 h-3.5" /> 결과 바로 보기
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                clearTimers();
                onCancel();
              }}
              className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 inline-flex items-center justify-center"
              title="취소"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 중앙 화투패 추첨 무대 */}
        <div className="px-5 py-5 flex flex-col items-center text-center">
          <div className="text-lg md:text-xl font-black mb-3">
            {phase === 'done' ? (
              <span className="text-amber-300">🎊 모든 선수의 조 편성이 완료되었습니다!</span>
            ) : (
              <>
                <span className="text-amber-300">{currentItem.entry.name}</span>
                <span className="text-sm font-extrabold text-sky-300 ml-1.5">
                  {currentItem.entry.grade}
                </span>
                <span className="text-white/90 ml-1">님의 조 뽑기!</span>
              </>
            )}
          </div>

          <div className="relative flex items-center justify-center my-1">
            <img
              src={getHwatuImg(displayGroupNo)}
              alt={`화투 ${displayGroupNo}조`}
              style={{ transform: cardTransform }}
              className={`w-28 h-44 md:w-32 md:h-48 object-cover rounded-2xl border-2 transition-transform duration-100 select-none ${
                isRevealedOrDone
                  ? 'border-amber-300 shadow-[0_0_36px_rgba(251,191,36,0.75)]'
                  : 'border-rose-400/70 shadow-[0_8px_28px_rgba(244,63,94,0.45)]'
              }`}
            />
            <span
              className={`absolute -bottom-3 px-3 py-0.5 rounded-full text-xs font-black shadow-lg border ${
                isRevealedOrDone
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-rose-600 text-white border-rose-400'
              }`}
            >
              {displayGroupNo}조
            </span>
          </div>

          <div className="h-10 mt-5 flex items-center justify-center">
            {phase === 'spinning' ? (
              <span className="text-sm font-black text-amber-300 animate-pulse">
                🎰 화투패 돌아가는 중...
              </span>
            ) : phase === 'revealed' ? (
              <span className="px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 text-sm md:text-base font-black shadow-lg">
                🎉 {currentItem.targetGroupNo}조 당첨!
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onComplete(session.groups, session.modeLabel)}
                className="h-10 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-black inline-flex items-center gap-1.5 shadow-lg transition"
              >
                <CheckCircle2 className="w-4 h-4" /> 완료 · 예선 대진표로 이동
              </button>
            )}
          </div>
        </div>

        {/* 하단: 실시간 조별 배정 현황판 */}
        <div className="px-4 pb-4 pt-2 border-t border-white/10 overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {liveGroupsPreview.map((g) => (
              <div
                key={`hw-g-${g.groupNo}`}
                className={`rounded-xl border p-2 transition ${
                  phase === 'revealed' && currentItem.targetGroupNo === g.groupNo
                    ? 'bg-amber-400/20 border-amber-300'
                    : 'bg-white/5 border-white/10'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-black mb-1.5">
                  <span className="text-amber-300">{g.groupNo}조</span>
                  <span className="text-slate-400">{g.entries.length}명</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {g.entries.map((e) => (
                    <span
                      key={e.id}
                      className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-white"
                    >
                      {e.name}
                    </span>
                  ))}
                  {g.entries.length === 0 && (
                    <span className="text-[10px] text-slate-500">대기 중...</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
