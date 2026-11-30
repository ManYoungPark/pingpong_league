// v2/app/src/components/tournament/GroupLeagueCard.tsx
// 예선 조별리그 1개 조 카드 (순위표 + 중앙 정렬 3열 경기 스코어 버튼) — 오픈대회·동호회 공용

import {
  computeGroupStandings,
  getGroupMatchPairs,
  type GroupMatchScore,
  type RawGroup,
} from '../../core/tournamentEngine';
import type { ScoreModalTarget } from './ScoreInputModal';

interface GroupLeagueCardProps {
  group: RawGroup;
  eventType: 'singles' | 'team';
  scores: Record<string, GroupMatchScore>;
  isHighlighted?: boolean;
  qualifyTopN?: number;
  onOpenScoreModal: (target: ScoreModalTarget) => void;
}

export function GroupLeagueCard({
  group,
  eventType,
  scores,
  isHighlighted = false,
  qualifyTopN = 2,
  onOpenScoreModal,
}: GroupLeagueCardProps) {
  const pairs = getGroupMatchPairs(group);
  const { standings, completedCount, totalMatches, isComplete } = computeGroupStandings(
    group,
    scores,
    qualifyTopN
  );

  return (
    <article
      id={`group-card-${group.groupNo}`}
      className={`bg-white rounded-2xl border-2 p-4 shadow-sm transition ${
        isHighlighted
          ? 'border-blue-600 ring-4 ring-blue-100'
          : isComplete
          ? 'border-emerald-300'
          : 'border-slate-200'
      }`}
    >
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2">
          <span className="bg-slate-900 text-white text-xs font-black px-2.5 py-1 rounded-lg">
            {group.groupNo}조
          </span>
          <span className="text-xs font-bold text-slate-500">
            {group.entries.length}
            {eventType === 'team' ? '팀' : '명'} · 상위 {qualifyTopN}
            {eventType === 'team' ? '팀' : '명'} 본선
          </span>
        </div>
        <span
          className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${
            isComplete
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-slate-100 text-slate-500'
          }`}
        >
          {isComplete ? '✅ 완료' : `${completedCount}/${totalMatches}경기`}
        </span>
      </div>

      {/* 조별 순위표 */}
      <div className="space-y-1.5 mb-3">
        {standings.map((st) => (
          <div
            key={st.entry.id}
            className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
              st.qualified
                ? 'bg-blue-50/70 border-blue-200'
                : isComplete
                ? 'bg-slate-50 border-slate-200 opacity-75'
                : 'bg-slate-50/60 border-slate-200'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                {st.rank !== null && (
                  <span
                    className={`text-[11px] font-black px-1.5 py-0.5 rounded ${
                      st.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : st.rank === 2
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {st.rank}위
                  </span>
                )}
                <span className="text-sm font-black text-slate-900 truncate">{st.entry.name}</span>
                {st.entry.grade && (
                  <span className="text-[11px] font-bold text-blue-600 shrink-0">
                    {st.entry.grade}
                  </span>
                )}
              </div>
              {eventType === 'singles' ? (
                <div className="text-xs font-semibold text-slate-500 truncate">{st.entry.club}</div>
              ) : (
                st.entry.roster &&
                st.entry.roster.length > 0 && (
                  <div className="text-[11px] font-semibold text-slate-500 truncate">
                    {st.entry.roster
                      .map((r) => `${r.name}${r.grade ? `(${r.grade})` : ''}`)
                      .join(' · ')}
                  </div>
                )
              )}
            </div>

            <div className="text-right shrink-0">
              <div className="text-xs font-black text-slate-800">
                {st.played > 0 ? `${st.wins}승 ${st.losses}패` : '-'}
              </div>
              <div className="text-[11px] font-bold text-slate-500">
                {st.qualified
                  ? st.rank === 1
                    ? '🏆 본선(1위)'
                    : '✅ 본선(2위)'
                  : isComplete
                  ? '탈락'
                  : st.played > 0
                  ? `득실 ${st.setDiff >= 0 ? '+' : ''}${st.setDiff}`
                  : '대기'}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 조별 경기 스코어 입력 버튼 (정중앙 고정 3열 그리드) */}
      <div className="pt-2.5 border-t border-dashed border-slate-200 space-y-1.5">
        {pairs.map((p) => {
          const sc = scores[p.matchKey];
          return (
            <button
              key={p.matchKey}
              onClick={() =>
                onOpenScoreModal({
                  kind: 'group',
                  key: p.matchKey,
                  title: `${group.groupNo}조 예선 경기 결과 입력`,
                  p1Label: p.e1.name,
                  p2Label: p.e2.name,
                })
              }
              className={`w-full px-2.5 py-2 rounded-lg border text-xs font-bold grid grid-cols-[1fr_auto_1fr] items-center gap-2 transition ${
                sc
                  ? 'bg-white border-emerald-200 hover:border-emerald-400'
                  : 'bg-slate-50 border-slate-200 hover:border-blue-400 hover:bg-blue-50/40'
              }`}
            >
              <span
                className={`truncate text-left ${
                  sc && sc.s1 > sc.s2 ? 'text-blue-700 font-black' : 'text-slate-700'
                }`}
              >
                {p.e1.name}
              </span>
              <span
                className={`px-2 py-0.5 rounded font-black text-center min-w-[54px] shrink-0 ${
                  sc ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {sc ? `${sc.s1} : ${sc.s2}` : '점수 입력'}
              </span>
              <span
                className={`truncate text-right ${
                  sc && sc.s2 > sc.s1 ? 'text-blue-700 font-black' : 'text-slate-700'
                }`}
              >
                {p.e2.name}
              </span>
            </button>
          );
        })}
      </div>
    </article>
  );
}
