// v2/app/src/components/club/ClubRoundRobinMatrix.tsx
// 동호회 리그전 전용 N×N 풀리그 크로스 테이블 (4~7명 1조에 최적화 · 기존 index.html 테이블 방식 + 동률 판정 계승)

import { Info, UserPlus, Wrench, Check, ArrowLeftRight, Lock } from 'lucide-react';
import {
  computeGroupStandings,
  type GroupMatchScore,
  type RawEntry,
  type RawGroup,
  type TieBreakReason,
} from '../../core/tournamentEngine';
import type { ScoreModalTarget } from '../tournament/ScoreInputModal';
import type { TieBreakModalTarget } from '../tournament/TieBreakModal';

interface ClubRoundRobinMatrixProps {
  group: RawGroup;
  scores: Record<string, GroupMatchScore>;
  manualRanks?: Record<string, number>;
  canEditRoster?: boolean;
  isEditingRoster?: boolean;
  onToggleEditRoster?: (groupNo: number) => void;
  onBlockedScoreClick?: (groupNo: number) => void;
  onOpenScoreModal: (target: ScoreModalTarget) => void;
  onOpenTieBreak?: (target: TieBreakModalTarget) => void;
  onClickPlayer?: (groupNo: number, entry: RawEntry) => void;
  onAddPlayerToGroup?: (groupNo: number) => void;
}

const TIE_BADGE_SHORT: Record<Exclude<TieBreakReason, 'TIE'>, string> = {
  H2H: '승자승',
  DIFF: '득실',
  SF: '다득',
};

export function ClubRoundRobinMatrix({
  group,
  scores,
  manualRanks,
  canEditRoster = false,
  isEditingRoster = false,
  onToggleEditRoster,
  onBlockedScoreClick,
  onOpenScoreModal,
  onOpenTieBreak,
  onClickPlayer,
  onAddPlayerToGroup,
}: ClubRoundRobinMatrixProps) {
  const n = group.entries.length;
  const upperCut = Math.round(n / 2); // 4명->2, 5명->3, 6명->3
  const { standings, completedCount, totalMatches, isComplete, hasUnresolvedTie } =
    computeGroupStandings(group, scores, upperCut, manualRanks);

  const standingById = new Map(standings.map((s) => [s.entry.id, s]));
  const editActive = Boolean(canEditRoster && isEditingRoster);

  return (
    <div
      className={`bg-white rounded-2xl border-2 shadow-sm overflow-hidden transition ${
        editActive
          ? 'border-dashed border-amber-500 ring-4 ring-amber-200/70'
          : hasUnresolvedTie
          ? 'border-amber-400'
          : isComplete
          ? 'border-emerald-300'
          : 'border-slate-200'
      }`}
    >
      {/* 조 헤더 */}
      <div
        className={`px-3.5 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${
          editActive
            ? 'bg-amber-50 border-amber-300'
            : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`text-xs font-black px-2.5 py-0.5 rounded-lg ${
              editActive
                ? 'bg-amber-500 text-slate-950'
                : isComplete
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            {group.groupNo}조
          </span>
          <span className="text-xs font-bold text-slate-500">{n}명 풀리그</span>
          {editActive ? (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 animate-pulse">
              🛠️ 수정 중
            </span>
          ) : (
            hasUnresolvedTie && (
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                ⚠ 동률 확정 필요
              </span>
            )
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {canEditRoster && editActive && onAddPlayerToGroup && (
            <button
              type="button"
              onClick={() => onAddPlayerToGroup(group.groupNo)}
              className="h-7 px-2.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-300 text-[11px] font-black inline-flex items-center gap-1 transition"
              title={`${group.groupNo}조에 대기 회원 또는 게스트 추가`}
            >
              <UserPlus className="w-3.5 h-3.5" /> 추가
            </button>
          )}
          {canEditRoster && onToggleEditRoster && (
            <button
              type="button"
              onClick={() => onToggleEditRoster(group.groupNo)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-black inline-flex items-center gap-1 transition shadow-2xs ${
                editActive
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-white hover:bg-amber-50 text-slate-700 border border-slate-300 hover:border-amber-400'
              }`}
              title={
                editActive
                  ? '조편성 수정을 마치고 점수 입력을 다시 허용합니다'
                  : '이 조의 선수를 다른 조로 이동하거나 추가/제외합니다'
              }
            >
              {editActive ? (
                <>
                  <Check className="w-3.5 h-3.5" /> 조편성 완료
                </>
              ) : (
                <>
                  <Wrench className="w-3 h-3" /> 조편성 수정
                </>
              )}
            </button>
          )}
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
      </div>

      {/* 조편성 수정 중 시각 안내 배너 */}
      {editActive && (
        <div className="px-3.5 py-1.5 bg-amber-100/90 border-b border-amber-300 text-[11px] font-black text-amber-950 flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeftRight className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            선수 이름을 클릭해 다른 조로 이동하거나 대기 명단으로 뺄 수 있습니다.
          </span>
          <span className="inline-flex items-center gap-1 text-rose-700">
            <Lock className="w-3 h-3" /> 점수 입력 잠금 (완료 버튼을 눌러주세요)
          </span>
        </div>
      )}

      {/* N×N 크로스 매트릭스 테이블 (자기 세트 점수만 깔끔하게 표시!) */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-600">
              <th className="py-2 px-2 sm:px-2.5 text-left font-black min-w-[72px] sm:min-w-[84px] border-r border-slate-200 sticky left-0 bg-slate-100 z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                선수
              </th>
              {group.entries.map((col) => (
                <th
                  key={`col-${col.id}`}
                  className="py-2 px-0.5 sm:px-1 text-center font-black min-w-[38px] sm:min-w-[44px] border-r border-slate-200"
                >
                  <div className="text-[11px] text-slate-900 truncate max-w-[48px] sm:max-w-[56px] mx-auto">
                    {col.name}
                  </div>
                </th>
              ))}
              <th className="py-2 px-1.5 sm:px-2 text-center font-black min-w-[44px] sm:min-w-[48px] border-r border-slate-200 bg-slate-50">
                승패
              </th>
              <th className="py-2 px-1 sm:px-1.5 text-center font-black min-w-[34px] sm:min-w-[38px] border-r border-slate-200 bg-slate-50">
                득실
              </th>
              <th className="py-2 px-1.5 sm:px-2 text-center font-black min-w-[52px] sm:min-w-[58px] bg-slate-50">순위</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {group.entries.map((rowEntry, rIdx) => {
              const st = standingById.get(rowEntry.id);
              const isTieUnresolved = Boolean(st?.isTie && !st.isManualRank);
              const hasTieBreakReason = Boolean(st?.tieReason && st.tieReason !== 'TIE');
              const clickableRank = Boolean(st?.rank && (st.isTie || hasTieBreakReason) && onOpenTieBreak);

              return (
                <tr key={`row-${rowEntry.id}`} className="hover:bg-slate-50/50">
                  {/* 좌측 고정 선수명 셀 (조편성 수정 모드일 때만 이동 버튼 활성화!) */}
                  <td
                    className={`py-2 px-2 sm:px-2.5 border-r border-slate-200 sticky left-0 z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] ${
                      editActive ? 'bg-amber-50/70' : 'bg-white'
                    }`}
                  >
                    {editActive && onClickPlayer ? (
                      <button
                        type="button"
                        onClick={() => onClickPlayer(group.groupNo, rowEntry)}
                        className="w-full px-1.5 py-1 rounded-lg bg-white border border-amber-400 hover:bg-amber-100 flex items-center gap-1 text-left transition cursor-pointer shadow-2xs"
                        title="클릭하여 다른 조로 이동 또는 대기 명단으로 빼기"
                      >
                        <ArrowLeftRight className="w-3 h-3 text-amber-600 shrink-0" />
                        <span className="font-black text-slate-900 whitespace-nowrap">
                          {rowEntry.name}
                        </span>
                        {rowEntry.grade && (
                          <span className="text-[10px] font-extrabold text-blue-600 shrink-0">
                            {rowEntry.grade}
                          </span>
                        )}
                      </button>
                    ) : (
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
                    )}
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
                          onClick={() => {
                            if (editActive) {
                              onBlockedScoreClick?.(group.groupNo);
                              return;
                            }
                            onOpenScoreModal({
                              kind: 'group',
                              key: matchKey,
                              title: `${group.groupNo}조 예선 경기 결과 입력`,
                              p1Label: group.entries[i1].name,
                              p2Label: group.entries[i2].name,
                            });
                          }}
                          className={`w-full h-8 rounded-md text-sm font-black transition flex items-center justify-center ${
                            editActive
                              ? 'bg-slate-100/80 text-slate-400 border border-dashed border-slate-300 opacity-50 cursor-not-allowed'
                              : sc
                              ? iWon
                                ? 'bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100'
                                : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'
                              : 'bg-white text-slate-300 border border-dashed border-slate-200 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/40'
                          }`}
                          title={
                            editActive
                              ? '조편성 수정 중에는 점수를 입력할 수 없습니다. [조편성 완료] 버튼을 눌러주세요.'
                              : `${rowEntry.name} vs ${colEntry.name} (${sc ? `${myScore}:${opScore}` : '점수 입력'})`
                          }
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

                  {/* 순위 + 동률 판정 근거 / 완전 동률 수동 확정 버튼 */}
                  <td className="py-1.5 px-1.5 text-center bg-slate-50/60 whitespace-nowrap">
                    {st?.rank ? (
                      clickableRank ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenTieBreak!({
                              groupNo: group.groupNo,
                              standing: st,
                              manualRanks,
                            })
                          }
                          className={`inline-flex items-center justify-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-black transition cursor-pointer ${
                            isTieUnresolved
                              ? 'bg-rose-100 text-rose-700 border border-rose-300 hover:bg-rose-200'
                              : st.isManualRank
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : st.rank === 1
                              ? 'bg-amber-400 text-slate-950 hover:bg-amber-500'
                              : st.rank === 2
                              ? 'bg-blue-600 text-white hover:bg-blue-700'
                              : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          }`}
                          title={
                            isTieUnresolved
                              ? '완전 동률 · 클릭하여 수동 순위 확정'
                              : st.isManualRank
                              ? '수동 확정된 순위 · 클릭하여 변경/해제'
                              : `${TIE_BADGE_SHORT[st.tieReason as Exclude<TieBreakReason, 'TIE'>]} 적용 · 클릭하여 판정 근거 보기`
                          }
                        >
                          <span>{st.rankLabel || `${st.rank}위`}</span>
                          {st.isManualRank ? (
                            <span className="text-[9px] opacity-90">·수동</span>
                          ) : hasTieBreakReason ? (
                            <Info className="w-3 h-3 opacity-75 shrink-0" />
                          ) : null}
                        </button>
                      ) : (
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
                      )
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
