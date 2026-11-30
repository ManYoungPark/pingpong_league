// v2/app/src/components/tournament/GroupLeagueCard.tsx
// 예선 조별리그 1개 조 카드 & 60조 대응 1줄 요약 아코디언 행 — 오픈대회·동호회 공용

import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import {
  computeGroupStandings,
  getGroupMatchPairs,
  type GroupMatchScore,
  type GroupStanding,
  type RawGroup,
} from '../../core/tournamentEngine';
import type { ScoreModalTarget } from './ScoreInputModal';
import { TieBreakModal, type TieBreakModalTarget } from './TieBreakModal';

interface GroupLeagueCardProps {
  group: RawGroup;
  eventType: 'singles' | 'team';
  scores: Record<string, GroupMatchScore>;
  isHighlighted?: boolean;
  qualifyTopN?: number;
  manualRanks?: Record<string, number>;
  onOpenScoreModal: (target: ScoreModalTarget) => void;
  onOpenTieBreak?: (target: TieBreakModalTarget) => void;
}

export function GroupLeagueCard({
  group,
  eventType,
  scores,
  isHighlighted = false,
  qualifyTopN = 2,
  manualRanks,
  onOpenScoreModal,
  onOpenTieBreak,
}: GroupLeagueCardProps) {
  const [localTieTarget, setLocalTieTarget] = useState<TieBreakModalTarget | null>(null);
  const pairs = getGroupMatchPairs(group);
  const { standings, completedCount, totalMatches, isComplete } = computeGroupStandings(
    group,
    scores,
    qualifyTopN,
    manualRanks
  );

  const openTie = (st: GroupStanding) => {
    const target: TieBreakModalTarget = { groupNo: group.groupNo, standing: st, manualRanks };
    if (onOpenTieBreak) onOpenTieBreak(target);
    else setLocalTieTarget(target);
  };

  return (
    <article
      id={`group-card-${group.groupNo}`}
      className={`bg-white rounded-xl border p-2.5 shadow-sm transition ${
        isHighlighted
          ? 'border-blue-600 ring-2 ring-blue-100'
          : isComplete
          ? 'border-emerald-300'
          : 'border-slate-200'
      }`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1.5">
          <span className="bg-slate-900 text-white text-[11px] font-black px-2 py-0.5 rounded-md">
            {group.groupNo}조
          </span>
          <span className="text-[11px] font-bold text-slate-500">
            {group.entries.length}
            {eventType === 'team' ? '팀' : '명'} · 상위 {qualifyTopN}
            {eventType === 'team' ? '팀' : '명'}
          </span>
        </div>
        <span
          className={`text-[11px] font-extrabold px-1.5 py-0.5 rounded-full ${
            isComplete
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-slate-100 text-slate-500'
          }`}
        >
          {isComplete ? '✅ 완료' : `${completedCount}/${totalMatches}`}
        </span>
      </div>

      {/* 조별 순위표 (컴팩트 1줄 행) */}
      <div className="space-y-1 mb-2">
        {standings.map((st) => (
          <div
            key={st.entry.id}
            className={`px-2 py-1 rounded-lg border flex items-center justify-between gap-1.5 ${
              st.qualified
                ? 'bg-blue-50/70 border-blue-200'
                : isComplete
                ? 'bg-slate-50 border-slate-200 opacity-75'
                : 'bg-slate-50/60 border-slate-200'
            }`}
          >
            <div className="min-w-0 flex-1 flex items-baseline gap-1 overflow-hidden">
              {st.rank !== null &&
                (st.isTie || (st.tieReason && st.tieReason !== 'TIE') ? (
                  <button
                    type="button"
                    onClick={() => openTie(st)}
                    className={`text-[10px] font-black px-1 py-0.2 rounded shrink-0 inline-flex items-center gap-0.5 cursor-pointer ${
                      st.isTie && !st.isManualRank
                        ? 'bg-rose-100 text-rose-700 border border-rose-300'
                        : st.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : st.rank === 2
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                    title="동률 판정 근거 보기 / 순위 확정"
                  >
                    <span>{st.rankLabel || `${st.rank}위`}</span>
                    <Info className="w-2.5 h-2.5 opacity-80" />
                  </button>
                ) : (
                  <span
                    className={`text-[10px] font-black px-1 py-0.2 rounded shrink-0 ${
                      st.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : st.rank === 2
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {st.rank}위
                  </span>
                ))}
              <span className="text-xs font-black text-slate-900 shrink-0">{st.entry.name}</span>
              {st.entry.grade && (
                <span className="text-[10px] font-bold text-blue-600 shrink-0">
                  {st.entry.grade}
                </span>
              )}
              <span className="text-[11px] font-semibold text-slate-500 truncate">
                {eventType === 'singles'
                  ? st.entry.club
                  : st.entry.roster?.length
                  ? st.entry.roster
                      .map((r) => `${r.name}${r.grade ? `(${r.grade})` : ''}`)
                      .join('·')
                  : st.entry.club}
              </span>
            </div>

            <div className="text-right shrink-0 flex items-center gap-1 text-[11px]">
              {st.played > 0 && (
                <span className="font-black text-slate-800">
                  {st.wins}승{st.losses}패
                </span>
              )}
              <span className="text-[10px] font-bold text-slate-500">
                {st.qualified
                  ? st.rank === 1
                    ? '🏆1위'
                    : '✅2위'
                  : isComplete
                  ? '탈락'
                  : st.played > 0
                  ? `${st.setDiff >= 0 ? '+' : ''}${st.setDiff}`
                  : '대기'}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* 조별 경기 스코어 입력 버튼 (정중앙 고정 3열 그리드) */}
      <div className="pt-1.5 border-t border-dashed border-slate-200 space-y-1">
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
              className={`w-full px-2 py-1 rounded-md border text-xs font-bold grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 transition ${
                sc
                  ? 'bg-white border-emerald-200 hover:border-emerald-400'
                  : 'bg-slate-50 border-slate-200 hover:border-blue-400 hover:bg-blue-50/40'
              }`}
            >
              <span
                className={`truncate text-left ${
                  sc && sc.s1 > sc.s2 ? 'text-rose-600 font-black' : 'text-slate-700'
                }`}
              >
                {p.e1.name}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded font-black text-center min-w-[50px] shrink-0 text-[11px] ${
                  sc ? 'bg-slate-100 border border-slate-200 text-slate-500' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {sc ? (
                  <>
                    <span className={sc.s1 > sc.s2 ? 'text-rose-600' : 'text-slate-600'}>{sc.s1}</span>
                    <span className="mx-0.5 text-slate-400">:</span>
                    <span className={sc.s2 > sc.s1 ? 'text-rose-600' : 'text-slate-600'}>{sc.s2}</span>
                  </>
                ) : (
                  '입력'
                )}
              </span>
              <span
                className={`truncate text-right ${
                  sc && sc.s2 > sc.s1 ? 'text-rose-600 font-black' : 'text-slate-700'
                }`}
              >
                {p.e2.name}
              </span>
            </button>
          );
        })}
      </div>
      {!onOpenTieBreak && (
        <TieBreakModal target={localTieTarget} onClose={() => setLocalTieTarget(null)} />
      )}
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
  manualRanks?: Record<string, number>;
  onOpenScoreModal: (target: ScoreModalTarget) => void;
  onOpenTieBreak?: (target: TieBreakModalTarget) => void;
}

export function GroupLeagueCompactRow({
  group,
  eventType,
  scores,
  isHighlighted = false,
  isExpanded,
  onToggleExpand,
  qualifyTopN = 2,
  manualRanks,
  onOpenScoreModal,
  onOpenTieBreak,
}: GroupLeagueCompactRowProps) {
  const [localTieTarget, setLocalTieTarget] = useState<TieBreakModalTarget | null>(null);
  const pairs = getGroupMatchPairs(group);
  const { standings, completedCount, totalMatches, isComplete } = computeGroupStandings(
    group,
    scores,
    qualifyTopN,
    manualRanks
  );

  const openTie = (st: GroupStanding) => {
    const target: TieBreakModalTarget = { groupNo: group.groupNo, standing: st, manualRanks };
    if (onOpenTieBreak) onOpenTieBreak(target);
    else setLocalTieTarget(target);
  };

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
      {/* 1줄 요약 헤더 (고정 균등 열 + '|' 구분선 · 모바일에서도 이름 100% 표시) */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full px-1.5 sm:px-2.5 py-1.5 flex items-center gap-1 sm:gap-2 text-left"
      >
        <span
          className={`text-[11px] sm:text-xs font-black px-1.5 sm:px-2 py-0.5 rounded-md shrink-0 min-w-[32px] sm:min-w-[44px] text-center ${
            isComplete ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'
          }`}
        >
          {group.groupNo}조
        </span>

        {/* 고정 균등 열(1/N) + 세로 '|' 구분선 — 모바일은 동호회명 생략해 이름 100% 확보 */}
        <div
          className="flex-1 min-w-0 grid items-center divide-x divide-slate-300"
          style={{ gridTemplateColumns: `repeat(${Math.max(standings.length, 1)}, minmax(0, 1fr))` }}
        >
          {standings.map((st) => {
            const hasRank = st.rank !== null;
            return (
              <div
                key={st.entry.id}
                className={`min-w-0 px-1 sm:px-2.5 py-0.5 ${
                  st.qualified
                    ? 'bg-blue-50/70 rounded-sm'
                    : isComplete
                    ? 'opacity-60'
                    : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline gap-0 sm:gap-1 min-w-0">
                  <div className="flex items-baseline gap-1 min-w-0">
                    {hasRank && (
                      <span
                        className={`text-[10px] font-black px-1 rounded shrink-0 leading-4 ${
                          st.isTie && !st.isManualRank
                            ? 'bg-rose-100 text-rose-700 border border-rose-300'
                            : st.rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : st.rank === 2
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        <span className="sm:hidden">
                          {st.isTie && !st.isManualRank ? `공${st.rank}` : st.rank}
                        </span>
                        <span className="hidden sm:inline">
                          {st.isTie && !st.isManualRank ? `공동${st.rank}` : `${st.rank}위`}
                        </span>
                      </span>
                    )}
                    <span className="text-[12px] sm:text-[13px] font-black text-slate-900 truncate">
                      {st.entry.name}
                    </span>
                    {st.entry.grade && (
                      <span className="text-[10px] sm:text-[11px] font-extrabold text-blue-600 shrink-0">
                        {st.entry.grade}
                      </span>
                    )}
                  </div>
                  {eventType === 'singles' && st.entry.club && (
                    <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate leading-tight">
                      <span className="sm:hidden">{st.entry.club}</span>
                      <span className="hidden sm:inline">({st.entry.club})</span>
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

        {/* 우측 진행률 기호 (완료 시 ✓ 기호로 자리 최소화) + PC 펼침 화살표 */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {isComplete ? (
            <span
              title="예선 완료"
              className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300 text-[11px] font-black inline-flex items-center justify-center"
            >
              ✓
            </span>
          ) : (
            <span className="text-[10px] font-extrabold px-1 py-0.5 rounded bg-slate-100 text-slate-500 min-w-[24px] text-center">
              {completedCount}/{totalMatches}
            </span>
          )}
          <span className="hidden sm:inline-flex">
            {isExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </span>
        </div>
      </button>

      {/* 클릭 시 펼쳐지는 상세 경기 점수 & 순위 영역 (컴팩트 h-8 통일) */}
      {isExpanded && (
        <div className="px-2.5 pb-2 pt-1.5 border-t border-dashed border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-2 bg-slate-50/70">
          {/* 왼쪽: 상세 순위표 — 우측 경기 행과 높이(h-8) 100% 일치 */}
          <div className="space-y-1">
            <div className="text-[10px] font-black text-slate-500 px-0.5">조별 상세 순위</div>
            {standings.map((st) => (
              <div
                key={st.entry.id}
                className={`h-8 px-2.5 rounded-md border flex items-center justify-between gap-2 text-xs ${
                  st.qualified
                    ? 'bg-blue-50/80 border-blue-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-hidden">
                  {st.rank !== null &&
                    (st.isTie || (st.tieReason && st.tieReason !== 'TIE') ? (
                      <button
                        type="button"
                        onClick={() => openTie(st)}
                        className={`text-[10px] font-black px-1 py-0.2 rounded shrink-0 inline-flex items-center gap-0.5 cursor-pointer ${
                          st.isTie && !st.isManualRank
                            ? 'bg-rose-100 text-rose-700 border border-rose-300'
                            : st.rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : st.rank === 2
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                        title="동률 판정 근거 보기 / 순위 확정"
                      >
                        <span>{st.rankLabel || `${st.rank}위`}</span>
                        <Info className="w-2.5 h-2.5 opacity-80" />
                      </button>
                    ) : (
                      <span
                        className={`text-[10px] font-black px-1 py-0.2 rounded shrink-0 ${
                          st.rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : st.rank === 2
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {st.rank}위
                      </span>
                    ))}
                  <span className="font-black text-slate-900 shrink-0">{st.entry.name}</span>
                  {st.entry.grade && (
                    <span className="text-[10px] font-bold text-blue-600 shrink-0">{st.entry.grade}</span>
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
                      <span className="font-black">{st.wins}승{st.losses}패</span>{' '}
                      <span className="text-slate-400">
                        ({st.setDiff >= 0 ? '+' : ''}{st.setDiff})
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">대기</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* 오른쪽: 경기별 상세 스코어 & 점수 입력 — 좌측 순위 행과 높이(h-8) 100% 일치 */}
          <div className="space-y-1">
            <div className="text-[10px] font-black text-slate-500 px-0.5">경기별 스코어 (클릭하여 입력/수정)</div>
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
                  className={`w-full h-8 px-2.5 rounded-md border text-xs font-bold grid grid-cols-[1fr_auto_1fr] items-center gap-2 transition ${
                    sc
                      ? 'bg-white border-emerald-200 hover:border-emerald-400'
                      : 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/40'
                  }`}
                >
                  <span
                    className={`truncate text-left ${
                      sc && sc.s1 > sc.s2 ? 'text-rose-600 font-black' : 'text-slate-700'
                    }`}
                  >
                    {p.e1.name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-black text-center min-w-[54px] shrink-0 text-[11px] ${
                      sc ? 'bg-slate-100 border border-slate-200 text-slate-500' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {sc ? (
                      <>
                        <span className={sc.s1 > sc.s2 ? 'text-rose-600' : 'text-slate-600'}>{sc.s1}</span>
                        <span className="mx-0.5 text-slate-400">:</span>
                        <span className={sc.s2 > sc.s1 ? 'text-rose-600' : 'text-slate-600'}>{sc.s2}</span>
                      </>
                    ) : (
                      '점수 입력'
                    )}
                  </span>
                  <span
                    className={`truncate text-right ${
                      sc && sc.s2 > sc.s1 ? 'text-rose-600 font-black' : 'text-slate-700'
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
      {!onOpenTieBreak && (
        <TieBreakModal target={localTieTarget} onClose={() => setLocalTieTarget(null)} />
      )}
    </div>
  );
}
