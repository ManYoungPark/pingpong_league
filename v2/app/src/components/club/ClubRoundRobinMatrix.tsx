// v2/app/src/components/club/ClubRoundRobinMatrix.tsx
// 동호회 리그전 전용 N×N 풀리그 크로스 테이블 (4~7명 1조에 최적화 · 기존 index.html 테이블 방식 계승)

import {
  computeGroupStandings,
  type GroupMatchScore,
  type RawGroup,
} from '../../core/tournamentEngine';
import type { ScoreModalTarget } from '../tournament/ScoreInputModal';

interface ClubRoundRobinMatrixProps {
  group: RawGroup;
  scores: Record<string, GroupMatchScore>;
  onOpenScoreModal: (target: ScoreModalTarget) => void;
}

export function ClubRoundRobinMatrix({
  group,
  scores,
  onOpenScoreModal,
}: ClubRoundRobinMatrixProps) {
  const n = group.entries.length;
  const upperCut = Math.round(n / 2); // 4명->2, 5명->3, 6명->3
  const { standings, completedCount, totalMatches, isComplete } = computeGroupStandings(
    group,
    scores,
    upperCut
  );

  const standingById = new Map(standings.map((s) => [s.entry.id, s]));

  return (
    <div
      className={`bg-white rounded-2xl border-2 shadow-sm overflow-hidden transition ${
        isComplete ? 'border-emerald-300' : 'border-slate-200'
      }`}
    >
      {/* 조 헤더 */}
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`text-xs font-black px-2.5 py-0.5 rounded-lg ${
              isComplete ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'
            }`}
          >
            {group.groupNo}조
          </span>
          <span className="text-xs font-bold text-slate-500">{n}명 풀리그</span>
        </div>

        <span
          className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
            isComplete
              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              : 'bg-white text-slate-500 border border-slate-200'
          }`}
        >
          {isComplete ? '✓ 완료' : `${completedCount}/${totalMatches}경기`}
        </span>
      </div>

      {/* N×N 크로스 매트릭스 테이블 (자기 세트 점수만 깔끔하게 표시!) */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-600">
              <th className="py-2 px-2.5 text-left font-black min-w-[84px] border-r border-slate-200 sticky left-0 bg-slate-100 z-10">
                선수
              </th>
              {group.entries.map((col) => (
                <th
                  key={`col-${col.id}`}
                  className="py-2 px-1 text-center font-black min-w-[44px] border-r border-slate-200"
                >
                  <div className="text-[11px] text-slate-900 truncate max-w-[56px] mx-auto">
                    {col.name}
                  </div>
                </th>
              ))}
              <th className="py-2 px-2 text-center font-black min-w-[48px] border-r border-slate-200 bg-slate-50">
                승패
              </th>
              <th className="py-2 px-1.5 text-center font-black min-w-[38px] border-r border-slate-200 bg-slate-50">
                득실
              </th>
              <th className="py-2 px-2 text-center font-black min-w-[44px] bg-slate-50">순위</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {group.entries.map((rowEntry, rIdx) => {
              const st = standingById.get(rowEntry.id);
              return (
                <tr key={`row-${rowEntry.id}`} className="hover:bg-slate-50/50">
                  {/* 좌측 고정 선수명 셀 (1. 2. 번호 제거) */}
                  <td className="py-2 px-2.5 border-r border-slate-200 sticky left-0 bg-white z-10">
                    <div className="flex items-baseline gap-1">
                      <span className="font-black text-slate-900 whitespace-nowrap">
                        {rowEntry.name}
                      </span>
                      {rowEntry.grade && (
                        <span className="text-[10px] font-extrabold text-blue-600 shrink-0">
                          {rowEntry.grade}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 교차 점수 셀 — 자기 점수만 표시 (예: 3 / 2) */}
                  {group.entries.map((colEntry, cIdx) => {
                    if (rIdx === cIdx) {
                      return (
                        <td
                          key={`cell-${rIdx}-${cIdx}`}
                          className="bg-slate-100/90 text-center text-slate-300 font-bold border-r border-slate-200 select-none"
                        >
                          ╲
                        </td>
                      );
                    }

                    const i1 = Math.min(rIdx, cIdx);
                    const i2 = Math.max(rIdx, cIdx);
                    const matchKey = `${group.groupNo}:${i1}-${i2}`;
                    const sc = scores[matchKey];
                    const myScore = sc ? (rIdx < cIdx ? sc.s1 : sc.s2) : null;
                    const opScore = sc ? (rIdx < cIdx ? sc.s2 : sc.s1) : null;
                    const iWon = myScore !== null && opScore !== null && myScore > opScore;

                    return (
                      <td
                        key={`cell-${rIdx}-${cIdx}`}
                        className="p-0.5 text-center border-r border-slate-200"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenScoreModal({
                              kind: 'group',
                              key: matchKey,
                              title: `${group.groupNo}조 예선 경기 결과 입력`,
                              p1Label: group.entries[i1].name,
                              p2Label: group.entries[i2].name,
                            })
                          }
                          className={`w-full h-8 rounded-md text-sm font-black transition flex items-center justify-center ${
                            sc
                              ? iWon
                                ? 'bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100'
                                : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'
                              : 'bg-white text-slate-300 border border-dashed border-slate-200 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/40'
                          }`}
                          title={`${rowEntry.name} vs ${colEntry.name} (${sc ? `${myScore}:${opScore}` : '점수 입력'})`}
                        >
                          {sc ? myScore : '+'}
                        </button>
                      </td>
                    );
                  })}

                  {/* 승패 */}
                  <td className="py-2 px-2 text-center font-black text-slate-800 border-r border-slate-200 bg-slate-50/60 whitespace-nowrap">
                    {st && st.played > 0 ? `${st.wins}승${st.losses}패` : '-'}
                  </td>

                  {/* 세트 득실 */}
                  <td className="py-2 px-1.5 text-center font-bold text-slate-600 border-r border-slate-200 bg-slate-50/60">
                    {st && st.played > 0 ? `${st.setDiff >= 0 ? '+' : ''}${st.setDiff}` : '-'}
                  </td>

                  {/* 순위만 깔끔하게 표시 */}
                  <td className="py-1.5 px-2 text-center bg-slate-50/60 whitespace-nowrap">
                    {st?.rank ? (
                      <span
                        className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[11px] font-black ${
                          st.rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : st.rank === 2
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {st.rank}위
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
