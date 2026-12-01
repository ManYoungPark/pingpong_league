// v2/app/src/components/club/ClubHistoryArchive.tsx
// 동호회 역대 리그 기록실 탭 (기존 index.html 📚 기록실 계승 + v2 공용 ClubRoundRobinMatrix 재사용!)
// - 날짜 드롭다운 + 이전/다음 회차 버튼으로 과거 43회차+ 전체 열람
// - 그날의 [🏆 최종 결과 발표(상위부/하위부)] + [N×N 예선 풀리그 표(동률 근거 포함)] + [상·하위부 본선 경기 결과]

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar, Trophy, RefreshCw } from 'lucide-react';
import {
  listClubHistoryBoards,
  loadClubHistoryDetail,
  type ClubHistoryDetail,
  type ClubHistoryListItem,
} from '../../core/boardRepository';
import type { GroupMatchScore, RawGroup } from '../../core/tournamentEngine';
import { ClubRoundRobinMatrix } from './ClubRoundRobinMatrix';
import { TieBreakModal, type TieBreakModalTarget } from '../tournament/TieBreakModal';

interface ClubHistoryArchiveProps {
  clubSlug: string;
  clubName: string;
}

/** head_to_head_logs(예선) -> ClubRoundRobinMatrix용 groupScores(`${groupNo}:${i}-${j}`) 자동 복원 */
function reconstructGroupScores(
  groups: RawGroup[],
  h2hRows: ClubHistoryDetail['h2hRows']
): Record<string, GroupMatchScore> {
  const scores: Record<string, GroupMatchScore> = {};
  const groupMatches = h2hRows.filter((m) => m.kind === 'group');

  // 이름 쌍 -> 스코어 맵 (양방향)
  const byPair = new Map<string, GroupMatchScore>();
  groupMatches.forEach((m) => {
    byPair.set(`${m.p1_name}|||${m.p2_name}`, { s1: m.s1, s2: m.s2 });
    byPair.set(`${m.p2_name}|||${m.p1_name}`, { s1: m.s2, s2: m.s1 });
  });

  groups.forEach((g) => {
    const n = g.entries.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const sc = byPair.get(`${g.entries[i].name}|||${g.entries[j].name}`);
        if (sc) {
          scores[`${g.groupNo}:${i}-${j}`] = sc;
        }
      }
    }
  });

  return scores;
}

export function ClubHistoryArchive({ clubSlug, clubName }: ClubHistoryArchiveProps) {
  const [list, setList] = useState<ClubHistoryListItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [detail, setDetail] = useState<ClubHistoryDetail | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [tieBreakModal, setTieBreakModal] = useState<TieBreakModalTarget | null>(null);

  const fetchList = async () => {
    setLoadingList(true);
    const res = await listClubHistoryBoards(clubSlug);
    setList(res.items);
    setSelectedIdx(0);
    setLoadingList(false);
  };

  useEffect(() => {
    void fetchList();
  }, [clubSlug]);

  const currentItem = list[selectedIdx] || null;

  useEffect(() => {
    if (!currentItem) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    void loadClubHistoryDetail(currentItem.slug).then((d) => {
      if (cancelled) return;
      setDetail(d);
      setLoadingDetail(false);
    });
    return () => {
      cancelled = true;
    };
  }, [currentItem?.slug]);

  const groups = useMemo<RawGroup[]>(
    () => detail?.dataset?.divisions?.[0]?.groups || [],
    [detail]
  );

  const reconstructedGroupScores = useMemo(
    () => (detail ? reconstructGroupScores(groups, detail.h2hRows) : {}),
    [detail, groups]
  );

  // 입상 요약 (상위부/전체부 vs 하위부)
  const podiumSummary = useMemo(() => {
    const upper = { winner: [] as string[], runnerUp: [] as string[], semis: [] as string[] };
    const lower = { winner: [] as string[], runnerUp: [] as string[], semis: [] as string[] };
    if (!detail) return { upper, lower, hasAny: false };

    detail.placements.forEach((p) => {
      const isLower = p.div_id === 'club-lower' || p.div_title.includes('하위');
      const target = isLower ? lower : upper;
      if (p.placement === '우승' || p.placement === '공동우승') target.winner.push(p.entry_name);
      else if (p.placement === '준우승') target.runnerUp.push(p.entry_name);
      else if (p.placement === '공동 3등' || p.placement === '4강') target.semis.push(p.entry_name);
    });

    return {
      upper,
      lower,
      hasAny: detail.placements.length > 0,
    };
  }, [detail]);

  const upperBracketMatches = useMemo(
    () =>
      (detail?.h2hRows || []).filter(
        (m) => m.kind === 'bracket' && !m.round_label.includes('하위')
      ),
    [detail]
  );

  const lowerBracketMatches = useMemo(
    () =>
      (detail?.h2hRows || []).filter(
        (m) => m.kind === 'bracket' && m.round_label.includes('하위')
      ),
    [detail]
  );

  return (
    <div className="space-y-4">
      {/* 상단 회차 선택 바 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
          <div>
            <div className="text-sm font-black text-slate-900">
              📚 {clubName} 역대 리그 기록실
            </div>
            <div className="text-[11px] font-bold text-slate-400">
              총 {list.length}회차 저장됨 · 날짜를 선택하면 그날의 예선표와 본선 결과를 그대로 볼 수 있습니다
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            disabled={selectedIdx >= list.length - 1 || loadingList}
            onClick={() => setSelectedIdx((i) => Math.min(list.length - 1, i + 1))}
            className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-black text-slate-700 inline-flex items-center gap-0.5"
            title="이전(더 과거) 회차"
          >
            <ChevronLeft className="w-4 h-4" /> 이전
          </button>

          <select
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
            disabled={list.length === 0}
            className="flex-1 sm:w-64 h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-black text-slate-900 outline-none focus:border-indigo-600"
          >
            {list.length === 0 ? (
              <option value={0}>저장된 과거 기록이 없습니다</option>
            ) : (
              list.map((it, idx) => (
                <option key={it.slug} value={idx}>
                  {it.match_date} · {it.title.replace(`${clubName} · `, '')} ({it.entries_count}명)
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            disabled={selectedIdx <= 0 || loadingList}
            onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
            className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-black text-slate-700 inline-flex items-center gap-0.5"
            title="다음(더 최근) 회차"
          >
            다음 <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void fetchList()}
            disabled={loadingList}
            className="h-9 w-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center"
            title="목록 새로고침"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 본문 */}
      {loadingList || loadingDetail ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-400">
          기록을 불러오는 중입니다...
        </div>
      ) : !detail ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-400">
          조회할 과거 리그 기록이 없습니다.
        </div>
      ) : (
        <div className="space-y-4">
          {/* 1. 🏆 그날의 최종 결과 발표 */}
          {podiumSummary.hasAny && (
            <div className="max-w-3xl mx-auto rounded-2xl border-2 border-amber-300 bg-gradient-to-b from-amber-50/90 to-yellow-50/60 p-4 shadow-sm space-y-3">
              <div className="text-center">
                <div className="text-sm md:text-base font-black text-slate-900">
                  🏆 {detail.match_date} 최종 결과 발표 🏆
                </div>
                <div className="text-[11px] font-bold text-slate-500 mt-0.5">
                  {detail.title} · 참가 {detail.entries_count}명 · 총 {detail.h2hRows.length}경기
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* 상위부 */}
                <div className="bg-white rounded-xl border border-amber-200/80 p-3.5 space-y-1.5 text-xs">
                  <div className="text-xs font-black text-amber-700 text-center pb-1.5 border-b border-slate-100">
                    상위 토너먼트
                  </div>
                  <div className="flex items-center gap-2 bg-amber-50/80 rounded-lg px-3 py-1.5">
                    <span className="text-[11px] font-black text-amber-800 w-16 shrink-0">🏆 우승</span>
                    <span className="text-sm font-black text-slate-950">
                      {podiumSummary.upper.winner.join(', ') || '-'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-1.5">
                    <span className="text-[11px] font-black text-slate-600 w-16 shrink-0">🥈 준우승</span>
                    <span className="text-xs font-extrabold text-slate-800">
                      {podiumSummary.upper.runnerUp.join(', ') || '-'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1">
                    <span className="text-[11px] font-black text-emerald-700 w-16 shrink-0">🥉 공동 3등</span>
                    <span className="text-xs font-bold text-slate-700">
                      {podiumSummary.upper.semis.join(', ') || '-'}
                    </span>
                  </div>
                </div>

                {/* 하위부 */}
                <div className="bg-white rounded-xl border border-blue-200/80 p-3.5 space-y-1.5 text-xs">
                  <div className="text-xs font-black text-blue-700 text-center pb-1.5 border-b border-slate-100">
                    하위 토너먼트
                  </div>
                  <div className="flex items-center gap-2 bg-blue-50/70 rounded-lg px-3 py-1.5">
                    <span className="text-[11px] font-black text-blue-800 w-16 shrink-0">🏆 우승</span>
                    <span className="text-sm font-black text-slate-950">
                      {podiumSummary.lower.winner.join(', ') || '-'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-1.5">
                    <span className="text-[11px] font-black text-slate-600 w-16 shrink-0">🥈 준우승</span>
                    <span className="text-xs font-extrabold text-slate-800">
                      {podiumSummary.lower.runnerUp.join(', ') || '-'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. 예선 조별 풀리그 N×N 테이블 (읽기 전용 재사용) */}
          {groups.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-black text-slate-700 px-1">
                📋 예선 조별리그 결과 ({groups.length}개 조 · 동률 ⓘ 버튼 클릭 시 판정 근거 확인 가능)
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                {groups.map((g) => (
                  <ClubRoundRobinMatrix
                    key={`${detail.slug}-g-${g.groupNo}`}
                    group={g}
                    scores={reconstructedGroupScores}
                    canEditRoster={false}
                    onOpenScoreModal={() => {
                      // 기록실은 읽기 전용
                    }}
                    onOpenTieBreak={setTieBreakModal}
                  />
                ))}
              </div>
            </div>
          )}

          {/* 3. 본선 토너먼트 경기 결과 (상위부 / 하위부) */}
          {(upperBracketMatches.length > 0 || lowerBracketMatches.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {upperBracketMatches.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200 flex items-center gap-1.5 text-xs font-black text-amber-900">
                    <Trophy className="w-3.5 h-3.5 text-amber-600" /> 상위 토너먼트 경기 기록 (
                    {upperBracketMatches.length}경기)
                  </div>
                  <div className="p-3 divide-y divide-slate-100 text-xs">
                    {upperBracketMatches.map((m, idx) => (
                      <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">
                          <span className={m.s1 > m.s2 ? 'text-blue-700 font-black' : ''}>
                            {m.p1_name}
                          </span>
                          <span className="mx-1.5 text-slate-300">vs</span>
                          <span className={m.s2 > m.s1 ? 'text-blue-700 font-black' : ''}>
                            {m.p2_name}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 font-black text-slate-800 shrink-0">
                          {m.s1} : {m.s2}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {lowerBracketMatches.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-4 py-2.5 bg-blue-50/70 border-b border-blue-200 flex items-center gap-1.5 text-xs font-black text-blue-900">
                    <Trophy className="w-3.5 h-3.5 text-blue-600" /> 하위 토너먼트 경기 기록 (
                    {lowerBracketMatches.length}경기)
                  </div>
                  <div className="p-3 divide-y divide-slate-100 text-xs">
                    {lowerBracketMatches.map((m, idx) => (
                      <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">
                          <span className={m.s1 > m.s2 ? 'text-blue-700 font-black' : ''}>
                            {m.p1_name}
                          </span>
                          <span className="mx-1.5 text-slate-300">vs</span>
                          <span className={m.s2 > m.s1 ? 'text-blue-700 font-black' : ''}>
                            {m.p2_name}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 font-black text-slate-800 shrink-0">
                          {m.s1} : {m.s2}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 동률 판정 근거 보기 모달 (읽기 전용) */}
      <TieBreakModal
        target={tieBreakModal}
        canEditManualRank={false}
        onClose={() => setTieBreakModal(null)}
      />
    </div>
  );
}
