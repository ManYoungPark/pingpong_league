// v2/app/src/components/tournament/GroupLeagueCard.tsx
// 예선 조별리그 1개 조 카드 & 60조 대응 1줄 요약 아코디언 행 — 오픈대회·동호회 공용

import { ChevronDown, ChevronUp } from 'lucide-react';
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

interface GroupLeagueCompactRowProps {
  group: RawGroup;
  eventType: 'singles' | 'team';
  scores: Record<string, GroupMatchScore>;
  isHighlighted?: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  qualifyTopN?: number;
  onOpenScoreModal: (target: ScoreModalTarget) => void;
}

export function GroupLeagueCompactRow({
  group,
  eventType,
  scores,
  isHighlighted = false,
  isExpanded,
  onToggleExpand,
  qualifyTopN = 2,
  onOpenScoreModal,
}: GroupLeagueCompactRowProps) {
  const pairs = getGroupMatchPairs(group);
  const { standings, completedCount, totalMatches, isComplete } = computeGroupStandings(
    group,
    scores,
    qualifyTopN
  );

  return (
    <div
      id={`group-card-${group.groupNo}`}
      className={`transition ${
        isHighlighted
          ? 'bg-blue-50/70 ring-2 ring-inset ring-blue-500'
          : isExpanded
          ? 'bg-slate-50/80'
          : 'bg-white hover:bg-slate-50/70'
      }`}
    >
      {/* 1줄 요약 헤더 (고정 균등 열 + '|' 구분선 · 클릭 시 상세 점수 펼침/접힘) */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full px-2.5 sm:px-3 py-2 flex items-center gap-2 text-left"
      >
        <span
          className={`text-[11px] sm:text-xs font-black px-2 py-0.5 rounded-md shrink-0 min-w-[40px] sm:min-w-[46px] text-center ${
            isComplete ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'
          }`}
        >
          {group.groupNo}조
        </span>

        {/* 고정 균등 열(1/N) + 세로 '|' 구분선 — PC·모바일 모두 열 위치 100% 일치 */}
        <div
          className="flex-1 min-w-0 grid items-center divide-x divide-slate-300"
          style={{ gridTemplateColumns: `repeat(${Math.max(standings.length, 1)}, minmax(0, 1fr))` }}
        >
          {standings.map((st) => {
            const hasRank = st.rank !== null;
            return (
              <div
                key={st.entry.id}
                className={`min-w-0 px-1.5 sm:px-2.5 py-0.5 ${
                  st.qualified
                    ? 'bg-blue-50/70 rounded-sm'
                    : isComplete
                    ? 'opacity-60'
                    : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1 min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    {hasRank && (
                      <span
                        className={`text-[9px] sm:text-[10px] font-black px-1 rounded shrink-0 ${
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
                    <span className="text-xs sm:text-[13px] font-black text-slate-900 truncate">
                      {st.entry.name}
                    </span>
                  </div>
                  {eventType === 'singles' && st.entry.club && (
                    <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">
                      ({st.entry.club})
                    </span>
                  )}
                  {st.played > 0 && (
                    <span className="hidden md:inline text-[10px] font-extrabold text-slate-400 shrink-0">
                      {st.wins}승{st.losses}패
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 우측 진행률 + 펼침 화살표 */}
        <div className="flex items-center gap-1 shrink-0">
          <span
            className={`text-[10px] sm:text-[11px] font-extrabold px-1.5 sm:px-2 py-0.5 rounded-full min-w-[34px] text-center ${
              isComplete
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {isComplete ? '완료' : `${completedCount}/${totalMatches}`}
          </span>
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </div>
      </button>

      {/* 클릭 시 펼쳐지는 상세 경기 점수 & 순위 영역 */}
      {isExpanded && (
        <div className="px-3 pb-3 pt-2 border-t border-dashed border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-3 bg-slate-50/70">
          {/* 왼쪽: 상세 순위표 (부수·동호회/로스터·득실) — 우측 경기 행과 높이(h-10) 100% 일치 */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-black text-slate-500 px-1">조별 상세 순위</div>
            {standings.map((st) => (
              <div
                key={st.entry.id}
                className={`h-10 px-3 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                  st.qualified
                    ? 'bg-blue-50/80 border-blue-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-hidden">
                  {st.rank !== null && (
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ${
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
                  <span className="font-black text-slate-900 shrink-0">{st.entry.name}</span>
                  {st.entry.grade && (
                    <span className="text-[11px] font-bold text-blue-600 shrink-0">{st.entry.grade}</span>
                  )}
                  <span className="text-[11px] font-semibold text-slate-500 truncate">
                    {eventType === 'singles'
                      ? st.entry.club
                      : st.entry.roster?.length
                      ? st.entry.roster.map((r) => `${r.name}${r.grade ? `(${r.grade})` : ''}`).join('·')
                      : st.entry.club}
                  </span>
                </div>
                <div className="text-right shrink-0 font-bold text-[11px] text-slate-700">
                  {st.played > 0 ? (
                    <>
                      <span className="font-black">{st.wins}승 {st.losses}패</span>{' '}
                      <span className="text-slate-400">
                        (득실 {st.setDiff >= 0 ? '+' : ''}{st.setDiff})
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">대기</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* 오른쪽: 경기별 상세 스코어 & 점수 입력 — 좌측 순위 행과 높이(h-10) 100% 일치 */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-black text-slate-500 px-1">경기별 스코어 (클릭하여 입력/수정)</div>
            {pairs.map((p, idx) => {
              const sc = scores[p.matchKey];
              return (
                <button
                  key={p.matchKey}
                  type="button"
                  onClick={() =>
                    onOpenScoreModal({
                      kind: 'group',
                      key: p.matchKey,
                      title: `${group.groupNo}조 ${idx + 1}경기 결과 입력`,
                      p1Label: p.e1.name,
                      p2Label: p.e2.name,
                    })
                  }
                  className={`w-full h-10 px-3 rounded-lg border text-xs font-bold grid grid-cols-[1fr_auto_1fr] items-center gap-2 transition ${
                    sc
                      ? 'bg-white border-emerald-200 hover:border-emerald-400'
                      : 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/40'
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
                    className={`px-2.5 py-1 rounded font-black text-center min-w-[64px] shrink-0 ${
                      sc ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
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
        </div>
      )}
    </div>
  );
}
