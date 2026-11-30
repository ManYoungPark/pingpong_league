// v2/app/src/components/tournament/TournamentDashboardModal.tsx
// 오픈대회 & 동호회 리그 공용 통합 통계 대시보드
// - 🏆 입상·메달(명예의 전당 + 동호회 메달 순위)
// - 📊 개인 전적 랭킹(승률·세트득실·개인 경기 일지)
// - ⚔️ 상대전적(H2H) 1:1 맞대결 검색
// - 📋 종목별 진행 현황 + 4시트 엑셀(.xlsx) 다운로드 + 🔒 대회 마감·DB 통계 정산

import { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Trophy,
  ClipboardList,
  Users,
  Swords,
  X,
  Search,
  Database,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  buildTournamentDashboardData,
  exportTournamentToExcel,
} from '../../core/excelExporter';
import {
  computeBoardAnalytics,
  computeHeadToHead,
} from '../../core/engine/analyticsEngine';
import { finalizeBoardAnalyticsToDb } from '../../core/boardRepository';
import type { DaejeonTournamentDataset, GroupMatchScore } from '../../core/tournamentEngine';

interface TournamentDashboardModalProps {
  open: boolean;
  onClose: () => void;
  dataset: DaejeonTournamentDataset;
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  boardSlug?: string;
  isHost?: boolean;
  dbConnected?: boolean;
  onJumpToDivision?: (divisionId: string) => void;
}

type DashboardTab = 'podium' | 'players' | 'h2h' | 'divisions';

export function TournamentDashboardModal({
  open,
  onClose,
  dataset,
  groupScoresByDiv,
  bracketScoresByDiv,
  boardSlug = 'daejeon_8th_live',
  isHost = false,
  dbConnected = false,
  onJumpToDivision,
}: TournamentDashboardModalProps) {
  const [tab, setTab] = useState<DashboardTab>('podium');
  const [exporting, setExporting] = useState(false);
  const [settling, setSettling] = useState(false);
  const [settleNotice, setSettleNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  // 개인 전적 검색 & 펼침 상태
  const [playerQuery, setPlayerQuery] = useState('');
  const [onlyPlayed, setOnlyPlayed] = useState(true);
  const [expandedPlayerKey, setExpandedPlayerKey] = useState<string | null>(null);

  // H2H 선택 상태
  const [h2hPlayerA, setH2hPlayerA] = useState('');
  const [h2hPlayerB, setH2hPlayerB] = useState('');

  const dashboard = useMemo(
    () => buildTournamentDashboardData(dataset, groupScoresByDiv, bracketScoresByDiv),
    [dataset, groupScoresByDiv, bracketScoresByDiv]
  );

  const analytics = useMemo(
    () => computeBoardAnalytics(dataset, groupScoresByDiv, bracketScoresByDiv),
    [dataset, groupScoresByDiv, bracketScoresByDiv]
  );

  const filteredPlayers = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    return analytics.playerStats
      .filter((p) => (!onlyPlayed || p.played > 0 || p.bestPlacement))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.club.toLowerCase().includes(q) ||
          p.grade.toLowerCase().includes(q)
      )
      .slice(0, 150);
  }, [analytics.playerStats, playerQuery, onlyPlayed]);

  const activePlayersForH2H = useMemo(
    () => analytics.playerStats.filter((p) => p.played > 0).slice(0, 300),
    [analytics.playerStats]
  );

  const h2hResult = useMemo(
    () => computeHeadToHead(analytics.h2hLogs, h2hPlayerA, h2hPlayerB),
    [analytics.h2hLogs, h2hPlayerA, h2hPlayerB]
  );

  if (!open) return null;

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportTournamentToExcel(dataset, groupScoresByDiv, bracketScoresByDiv);
    } finally {
      setExporting(false);
    }
  };

  const handleSettleToDb = async () => {
    if (!isHost || settling) return;
    setSettling(true);
    setSettleNotice(null);
    const res = await finalizeBoardAnalyticsToDb({
      slug: boardSlug,
      dataset,
      groupScoresByDiv,
      bracketScoresByDiv,
      markFinished: true,
    });
    setSettling(false);
    if (res.ok) {
      setSettleNotice({
        ok: true,
        msg: `✅ DB 통계 정산 완료! (입상 ${res.placementsCount}건 · 개인전적 ${res.playersCount}명 · 맞대결 ${res.matchesCount}경기 저장)`,
      });
    } else {
      setSettleNotice({
        ok: false,
        msg: `⚠️ DB 정산 실패: ${res.error || 'Supabase pingpong_v2 스키마 연결을 확인해 주세요.'}`,
      });
    }
  };

  const podiumCompleted = analytics.podiumByDiv.filter(
    (d) => d.champions.length > 0 || d.thirds.length > 0
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2.5 md:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 md:px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-amber-400" />
              <h2 className="text-base md:text-lg font-black">통합 통계 대시보드</h2>
            </div>
            <div className="text-[11px] md:text-xs text-slate-300 font-semibold mt-0.5">
              {dataset.tournamentTitle} · 입상·메달·개인전적·상대전적(H2H)·엑셀 집계
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isHost && (
              <button
                onClick={handleSettleToDb}
                disabled={settling}
                className="h-9 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white text-xs font-black inline-flex items-center gap-1.5 shadow transition"
                title={
                  dbConnected
                    ? '입상·개인전적·상대전적을 Supabase DB 요약 테이블에 영구 정산합니다'
                    : 'Supabase pingpong_v2 스키마 연결 후 DB에 영구 정산할 수 있습니다'
                }
              >
                <Database className="w-3.5 h-3.5" />
                {settling ? 'DB 정산 중…' : '마감 · DB 통계 정산'}
              </button>
            )}
            <button
              onClick={handleExport}
              disabled={exporting}
              className="h-9 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow transition"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting ? '생성 중…' : '엑셀(.xlsx)'}
            </button>
            <button
              onClick={onClose}
              className="h-9 w-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* DB 정산 알림 */}
        {settleNotice && (
          <div
            className={`px-4 py-2 text-xs font-black border-b shrink-0 ${
              settleNotice.ok
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-900 border-amber-200'
            }`}
          >
            {settleNotice.msg}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <div className="text-[10px] font-bold text-slate-500">전체 종목</div>
            <div className="text-lg font-black text-slate-900">
              {analytics.kpis.totalDivisions}개{' '}
              <span className="text-[11px] font-bold text-emerald-600">
                (완료 {analytics.kpis.finishedDivisions})
              </span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <div className="text-[10px] font-bold text-slate-500">총 참가자/팀</div>
            <div className="text-lg font-black text-blue-700">
              {analytics.kpis.totalEntries.toLocaleString()}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <div className="text-[10px] font-bold text-slate-500">참가 동호회</div>
            <div className="text-lg font-black text-indigo-700">
              {analytics.clubRankings.length}개
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
            <div className="text-[10px] font-bold text-slate-500">완료 경기</div>
            <div className="text-lg font-black text-emerald-700">
              {analytics.kpis.completedMatches.toLocaleString()}
              <span className="text-[11px] font-bold text-slate-400">
                /{analytics.kpis.totalMatches.toLocaleString()}
              </span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-3 py-2 col-span-2 sm:col-span-1">
            <div className="text-[10px] font-bold text-slate-500">전체 진행률</div>
            <div className="text-lg font-black text-amber-600">{analytics.kpis.completionPct}%</div>
          </div>
        </div>

        {/* 4 Reusable Tabs */}
        <div className="px-3 md:px-4 pt-2.5 pb-2 bg-white border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {(
            [
              ['podium', `🏆 입상 · 메달`, Trophy],
              ['players', `📊 개인 전적 (${analytics.playerStats.filter((p) => p.played > 0).length})`, Users],
              ['h2h', `⚔️ 상대전적 (H2H)`, Swords],
              ['divisions', `📋 종목별 현황 (${dashboard.divisionRows.length})`, ClipboardList],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                tab === key
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-4 space-y-5">
          {/* TAB 1: 🏆 입상 · 메달 */}
          {tab === 'podium' && (
            <>
              {/* 종목별 명예의 전당 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-amber-500" /> 종목별 입상자 명예의 전당
                  </h3>
                  <span className="text-[11px] font-bold text-slate-400">
                    입상 확정 {podiumCompleted.length}/{analytics.podiumByDiv.length}개 종목
                  </span>
                </div>

                {podiumCompleted.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs font-bold text-slate-400">
                    아직 본선 입상자가 확정된 종목이 없습니다. 본선 경기를 입력하거나 [본선 랜덤 완성]을 실행해 보세요!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {podiumCompleted.map((row) => (
                      <div
                        key={row.divId}
                        className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/70 to-white p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-amber-200/70 pb-1.5">
                          <span className="text-xs font-black text-slate-900">{row.divTitle}</span>
                          {onJumpToDivision && (
                            <button
                              onClick={() => {
                                onJumpToDivision(row.divId);
                                onClose();
                              }}
                              className="text-[10px] font-black text-blue-600 hover:underline"
                            >
                              대진표 보기 →
                            </button>
                          )}
                        </div>
                        <div className="space-y-1 text-xs">
                          {row.champions.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-black shrink-0">
                                {row.isCoChampion ? '🏆 공동우승' : '🏆 우승'}
                              </span>
                              <span className="font-black text-slate-900 truncate">
                                {row.champions
                                  .map((e) => `${e.name}${e.grade ? ` ${e.grade}` : ''} (${e.club})`)
                                  .join(' · ')}
                              </span>
                            </div>
                          )}
                          {!row.isCoChampion && row.runnerUp && (
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-black shrink-0">
                                🥈 준우승
                              </span>
                              <span className="font-extrabold text-slate-800 truncate">
                                {row.runnerUp.name} {row.runnerUp.grade} ({row.runnerUp.club})
                              </span>
                            </div>
                          )}
                          {row.thirds.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black shrink-0">
                                🥉 공동 3등
                              </span>
                              <span className="font-bold text-slate-700 truncate">
                                {row.thirds.map((e) => `${e.name} (${e.club})`).join(' · ')}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 동호회별 메달 & 승률 순위표 */}
              <div className="space-y-2">
                <h3 className="text-sm font-black text-slate-900">
                  🏅 동호회별 메달 · 승률 종합 순위 (상위 30개)
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-2.5 text-center w-10">순위</th>
                        <th className="py-2 px-2.5">동호회명</th>
                        <th className="py-2 px-2 text-center">🏆금</th>
                        <th className="py-2 px-2 text-center">🥈은</th>
                        <th className="py-2 px-2 text-center">🥉동</th>
                        <th className="py-2 px-2 text-center">참가</th>
                        <th className="py-2 px-2 text-center">승-패</th>
                        <th className="py-2 px-2 text-right">승률</th>
                        <th className="py-2 px-2.5 text-right">종합점수</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.clubRankings.slice(0, 30).map((c, idx) => (
                        <tr key={c.club} className="hover:bg-slate-50">
                          <td className="py-2 px-2.5 text-center font-black text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2.5 font-black text-slate-900">{c.club}</td>
                          <td className="py-2 px-2 text-center font-black text-red-600">
                            {c.golds || '-'}
                          </td>
                          <td className="py-2 px-2 text-center font-black text-blue-600">
                            {c.silvers || '-'}
                          </td>
                          <td className="py-2 px-2 text-center font-black text-emerald-600">
                            {c.bronzes || '-'}
                          </td>
                          <td className="py-2 px-2 text-center font-bold text-slate-600">
                            {c.entriesCount}
                          </td>
                          <td className="py-2 px-2 text-center font-bold text-slate-700">
                            {c.wins + c.losses > 0 ? `${c.wins}승 ${c.losses}패` : '-'}
                          </td>
                          <td className="py-2 px-2 text-right font-extrabold text-slate-700">
                            {c.wins + c.losses > 0 ? `${c.winRate}%` : '-'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-black text-indigo-700">
                            {c.medalPoints}점
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: 📊 개인 전적 랭킹 */}
          {tab === 'players' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={playerQuery}
                    onChange={(e) => setPlayerQuery(e.target.value)}
                    placeholder="선수 이름 · 동호회 · 부수 검색..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs font-bold outline-none focus:border-blue-600"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyPlayed}
                    onChange={(e) => setOnlyPlayed(e.target.checked)}
                    className="accent-blue-600"
                  />
                  경기 기록 있는 선수만 보기
                </label>
              </div>

              {filteredPlayers.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center text-xs font-bold text-slate-400">
                  조건에 맞는 경기 기록이 없습니다. (경기 점수를 입력하면 개인 전적과 승률이 자동 집계됩니다.)
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                  {filteredPlayers.map((p, idx) => {
                    const isOpen = expandedPlayerKey === p.key;
                    const myMatches = isOpen
                      ? analytics.h2hLogs.filter((m) => m.p1Key === p.key || m.p2Key === p.key)
                      : [];
                    return (
                      <div key={p.key} className="bg-white">
                        <button
                          type="button"
                          onClick={() => setExpandedPlayerKey(isOpen ? null : p.key)}
                          className="w-full px-3 py-2 flex items-center gap-2 text-left hover:bg-slate-50 text-xs"
                        >
                          <span className="w-6 text-center font-black text-slate-400 shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1 flex items-baseline gap-1.5 flex-wrap">
                            <span className="font-black text-slate-900">{p.name}</span>
                            {p.grade && (
                              <span className="text-[11px] font-bold text-blue-600">{p.grade}</span>
                            )}
                            <span className="text-[11px] font-semibold text-slate-500">
                              ({p.club})
                            </span>
                            {p.bestPlacement && (
                              <span
                                className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                                  p.bestPlacement.includes('우승') && !p.bestPlacement.includes('준')
                                    ? 'bg-red-600 text-white'
                                    : p.bestPlacement === '준우승'
                                    ? 'bg-blue-600 text-white'
                                    : p.bestPlacement === '공동 3등'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {p.bestPlacement}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 shrink-0 text-[11px]">
                            <span className="font-black text-slate-800">
                              {p.wins}승 {p.losses}패
                            </span>
                            <span className="font-extrabold text-blue-700 w-11 text-right">
                              {p.winRate}%
                            </span>
                            <span className="hidden sm:inline font-bold text-slate-500 w-12 text-right">
                              득실 {p.setDiff >= 0 ? '+' : ''}
                              {p.setDiff}
                            </span>
                            {isOpen ? (
                              <ChevronUp className="w-4 h-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-4 pb-3 pt-1.5 bg-slate-50 border-t border-dashed border-slate-200 space-y-1">
                            <div className="text-[10px] font-black text-slate-500">
                              경기 일지 ({myMatches.length}경기 · 세트 {p.setsWon}:{p.setsLost})
                            </div>
                            {myMatches.map((m) => {
                              const amP1 = m.p1Key === p.key;
                              const oppName = amP1 ? m.p2Name : m.p1Name;
                              const oppClub = amP1 ? m.p2Club : m.p1Club;
                              const myS = amP1 ? m.s1 : m.s2;
                              const opS = amP1 ? m.s2 : m.s1;
                              const won = m.isCoChampion || myS > opS;
                              return (
                                <div
                                  key={`${m.divId}-${m.kind}-${m.matchKey}`}
                                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="truncate">
                                    <span className="font-bold text-slate-400 mr-1.5">
                                      [{m.roundLabel}]
                                    </span>
                                    <span className="font-black text-slate-800">vs {oppName}</span>{' '}
                                    <span className="text-slate-500">({oppClub})</span>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded font-black shrink-0 ${
                                      m.isCoChampion
                                        ? 'bg-amber-100 text-amber-800'
                                        : won
                                        ? 'bg-rose-50 text-rose-600'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {m.isCoChampion ? '공동우승' : `${won ? '승' : '패'} ${myS}:${opS}`}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ⚔️ 상대전적 (H2H) */}
          {tab === 'h2h' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-black text-slate-500 mb-1">선수 A</label>
                  <select
                    value={h2hPlayerA}
                    onChange={(e) => setH2hPlayerA(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-black outline-none focus:border-blue-600"
                  >
                    <option value="">-- 선수 A 선택 --</option>
                    {activePlayersForH2H.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name} {p.grade} ({p.club}) — {p.wins}승{p.losses}패
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-black text-slate-500 mb-1">선수 B</label>
                  <select
                    value={h2hPlayerB}
                    onChange={(e) => setH2hPlayerB(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-black outline-none focus:border-blue-600"
                  >
                    <option value="">-- 선수 B 선택 --</option>
                    {activePlayersForH2H.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name} {p.grade} ({p.club}) — {p.wins}승{p.losses}패
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {h2hPlayerA && h2hPlayerB && h2hPlayerA !== h2hPlayerB ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-slate-900 text-white grid grid-cols-3 items-center text-center">
                    <div>
                      <div className="text-sm font-black">{h2hPlayerA.split('::')[0]}</div>
                      <div className="text-[11px] text-slate-400">{h2hPlayerA.split('::')[1]}</div>
                    </div>
                    <div>
                      <div className="text-2xl font-black text-amber-400">
                        {h2hResult.aWins} : {h2hResult.bWins}
                      </div>
                      <div className="text-[11px] font-bold text-slate-300">
                        세트 {h2hResult.aSets} : {h2hResult.bSets}
                      </div>
                    </div>
                    <div>
                      <div className="text-sm font-black">{h2hPlayerB.split('::')[0]}</div>
                      <div className="text-[11px] text-slate-400">{h2hPlayerB.split('::')[1]}</div>
                    </div>
                  </div>

                  {h2hResult.matches.length === 0 ? (
                    <div className="p-6 text-center text-xs font-bold text-slate-400 rounded-xl border border-dashed border-slate-300">
                      두 선수의 맞대결 기록이 없습니다.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {h2hResult.matches.map((m) => (
                        <div
                          key={`${m.divId}-${m.kind}-${m.matchKey}`}
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-slate-500">
                            {m.divTitle} · {m.roundLabel}
                          </span>
                          <span className="font-black text-slate-900">
                            {m.p1Name}{' '}
                            <span className="text-rose-600">
                              {m.isCoChampion ? '공동우승' : `${m.s1} : ${m.s2}`}
                            </span>{' '}
                            {m.p2Name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-8 text-center text-xs font-bold text-slate-400 rounded-xl border border-dashed border-slate-300">
                  위에서 두 선수를 선택하면 1:1 통산 전적과 맞대결 상세 기록을 바로 확인할 수 있습니다.
                </div>
              )}
            </div>
          )}

          {/* TAB 4: 📋 종목별 현황 */}
          {tab === 'divisions' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-2.5">종목명</th>
                    <th className="py-2 px-2 text-center">유형</th>
                    <th className="py-2 px-2 text-right">참가</th>
                    <th className="py-2 px-2 text-right">조수</th>
                    <th className="py-2 px-2 text-center">예선 진행</th>
                    <th className="py-2 px-2 text-center">본선</th>
                    <th className="py-2 px-2.5">우승자</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dashboard.divisionRows.map((r) => {
                    const pct = r.groupCount
                      ? Math.round((r.completedGroups / r.groupCount) * 100)
                      : 0;
                    return (
                      <tr
                        key={r.divisionId}
                        onClick={() => {
                          if (onJumpToDivision) {
                            onJumpToDivision(r.divisionId);
                            onClose();
                          }
                        }}
                        className="hover:bg-blue-50/60 cursor-pointer transition"
                      >
                        <td className="py-2 px-2.5 font-black text-slate-900">{r.title}</td>
                        <td className="py-2 px-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              r.eventType === 'team'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {r.eventType === 'team' ? '단체전' : '단식'}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right font-extrabold text-slate-800">
                          {r.entryCount}
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-slate-600">
                          {r.groupCount}조
                        </td>
                        <td className="py-2 px-2 text-center">
                          <span className="font-extrabold text-slate-700">
                            {r.completedGroups}/{r.groupCount} ({pct}%)
                          </span>
                        </td>
                        <td className="py-2 px-2 text-center font-black text-slate-700">
                          {r.bracketSize}강
                        </td>
                        <td className="py-2 px-2.5 font-black text-amber-700">
                          {r.champion && r.champion !== '-' ? (
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              {r.champion}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
