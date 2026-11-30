// v2/app/src/components/tournament/BracketRoundCards.tsx
// 모바일 추천 본선 라운드별 매치 카드 그리드 — 오픈대회·동호회 공용

import type { BracketMatch, BracketRound } from '../../core/tournamentEngine';

interface BracketRoundCardsProps {
  rounds: BracketRound[];
  selectedRoundIdx: number;
  onSelectRoundIdx: (idx: number) => void;
  eventType: 'singles' | 'team';
  onSelectMatch: (m: BracketMatch) => void;
}

export function BracketRoundCards({
  rounds,
  selectedRoundIdx,
  onSelectRoundIdx,
  eventType,
  onSelectMatch,
}: BracketRoundCardsProps) {
  const safeIdx = Math.min(selectedRoundIdx, Math.max(0, rounds.length - 1));
  const activeRound = rounds[safeIdx];

  return (
    <>
      {/* 라운드 탭 스위처 (128강 / 64강 / 32강 / 16강 / 8강 / 4강 / 결승) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {rounds.map((r, idx) => (
          <button
            key={r.roundName}
            onClick={() => onSelectRoundIdx(idx)}
            className={`px-4 py-2 rounded-full text-sm font-black whitespace-nowrap border transition ${
              safeIdx === idx
                ? 'bg-blue-600 text-white border-blue-600 shadow'
                : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400'
            }`}
          >
            {r.roundName} ({r.matches.length})
          </button>
        ))}
      </div>

      {/* 선택 라운드 매치 카드 그리드 */}
      {activeRound && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {activeRound.matches.map((m) => {
            const isByeMatch = m.slot1.isBye || m.slot2.isBye;
            const canInput = !isByeMatch && Boolean(m.slot1.entry && m.slot2.entry);

            return (
              <div
                key={m.matchId}
                onClick={() => canInput && onSelectMatch(m)}
                className={`bg-white rounded-2xl border-2 p-4 shadow-sm transition ${
                  canInput ? 'cursor-pointer hover:border-blue-500' : ''
                } ${
                  m.winner
                    ? 'border-emerald-300'
                    : isByeMatch
                    ? 'border-slate-200 bg-slate-50'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-extrabold text-slate-500 mb-2.5">
                  <span>
                    {m.roundName} · 제 {m.matchNo}경기
                  </span>
                  <span
                    className={
                      m.winner ? 'text-emerald-600' : canInput ? 'text-blue-600' : 'text-slate-400'
                    }
                  >
                    {isByeMatch
                      ? '부전승 (BYE)'
                      : m.score
                      ? `✅ ${m.score.s1} : ${m.score.s2}`
                      : canInput
                      ? '터치하여 점수 입력'
                      : '진출자 대기'}
                  </span>
                </div>

                <div className="space-y-2">
                  {[
                    { slot: m.slot1, isWin: m.winner === m.slot1, score: m.score?.s1 },
                    { slot: m.slot2, isWin: m.winner === m.slot2, score: m.score?.s2 },
                  ].map((row, idx) => (
                    <div
                      key={idx}
                      className={`px-3 py-2 rounded-xl border flex items-center justify-between ${
                        row.isWin ? 'bg-blue-50 border-blue-300' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-500">{row.slot.label}</div>
                        <div
                          className={`text-sm font-black truncate ${
                            row.slot.isBye
                              ? 'text-slate-400 italic'
                              : row.isWin
                              ? 'text-blue-800'
                              : row.slot.entry
                              ? 'text-slate-900'
                              : 'text-slate-400'
                          }`}
                        >
                          {row.slot.isBye
                            ? 'BYE (부전승)'
                            : row.slot.entry
                            ? `${row.slot.entry.name} ${row.slot.entry.grade}`
                            : `${row.slot.label} 대기 중`}
                        </div>
                        {row.slot.entry && eventType === 'singles' && (
                          <div className="text-[11px] font-semibold text-slate-500 truncate">
                            {row.slot.entry.club}
                          </div>
                        )}
                        {row.slot.entry &&
                          eventType === 'team' &&
                          row.slot.entry.roster &&
                          row.slot.entry.roster.length > 0 && (
                            <div className="text-[11px] font-semibold text-slate-500 truncate">
                              {row.slot.entry.roster
                                .map((r) => `${r.name}${r.grade ? `(${r.grade})` : ''}`)
                                .join(' · ')}
                            </div>
                          )}
                      </div>
                      {row.score !== undefined && (
                        <span className="text-base font-black text-slate-900 px-2">{row.score}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
