// v2/app/src/components/club/ClubAnalyticsDashboard.tsx
// 동호회 전용 누적 통계 대시보드 (대덕밸리 dashboard.js 핵심 UX 계승 + 멀티 동호회 100% 재사용)
// - 상단 KPI 5종 (누적 리그 · 총 경기 · 최다 우승 · 최다 출석 · 최고 승률)
// - 종합 랭킹 가로 막대 차트 4종 (우승 · 출석 · 승률 · 종합 포인트)
// - 개인 상세 프로파일 + 6각형 능력치 레이더 차트 (순수 SVG · 초고속 0ms 렌더링) + 라이벌(천적/최고승률) 분석
// - 1:1 상대전적(H2H) 검색기 + Supabase DB 누적 데이터 자동 합산!

import { useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  Flame,
  CalendarCheck,
  Users,
  Swords,
  Search,
  RefreshCw,
  Database,
  Award,
  TrendingUp,
} from 'lucide-react';
import {
  loadClubCumulativeStats,
  type ClubCumulativeDbData,
} from '../../core/boardRepository';
import {
  computeBoardAnalytics,
  type H2HMatchRecord,
} from '../../core/engine/analyticsEngine';
import type { DaejeonTournamentDataset, GroupMatchScore } from '../../core/tournamentEngine';
import type { ClubMember } from '../../core/engine/clubLeagueEngine';

interface ClubAnalyticsDashboardProps {
  clubSlug: string;
  clubName: string;
  currentBoardSlug: string;
  dataset: DaejeonTournamentDataset;
  groupScores: Record<string, GroupMatchScore>;
  bracketScores: Record<string, GroupMatchScore>;
  members: ClubMember[];
  isOfficer: boolean;
  onSettleCurrentToDb: () => Promise<void>;
}

interface AggregatedClubPlayer {
  name: string;
  grade: string;
  attendCount: number;
  played: number;
  wins: number;
  losses: number;
  setsWon: number;
  setsLost: number;
  bracketPlayed: number;
  bracketWins: number;
  titles: number;
  runnerUps: number;
  thirds: number;
  points: number;
  winRate: number;
  setWinRate: number;
  bracketWinRate: number;
  opponents: Map<
    string,
    { oppName: string; played: number; wins: number; losses: number; setsWon: number; setsLost: number }
  >;
}

/** 6각형 능력치 레이더 차트 (순수 SVG — 외부 라이브러리 0KB!) */
function HexRadarChart({
  values,
  labels,
}: {
  values: [number, number, number, number, number, number];
  labels: [string, string, string, string, string, string];
}) {
  const cx = 130;
  const cy = 118;
  const R = 76;

  const pt = (idx: number, ratio: number): [number, number] => {
    const angle = (-90 + idx * 60) * (Math.PI / 180);
    return [cx + Math.cos(angle) * R * ratio, cy + Math.sin(angle) * R * ratio];
  };

  const ringPolys = [0.25, 0.5, 0.75, 1].map((r) =>
    Array.from({ length: 6 }, (_, i) => pt(i, r).join(',')).join(' ')
  );

  const dataPoly = values
    .map((v, i) => pt(i, Math.max(0.08, Math.min(1, v / 100))).join(','))
    .join(' ');

  return (
    <svg viewBox="0 0 260 240" className="w-full max-w-[260px] mx-auto select-none">
      {/* 가이드 6각형 링 */}
      {ringPolys.map((poly, idx) => (
        <polygon
          key={idx}
          points={poly}
          fill={idx === 3 ? '#f8fafc' : 'none'}
          stroke="#cbd5e1"
          strokeWidth={idx === 3 ? 1.4 : 0.9}
          strokeDasharray={idx < 3 ? '3 2' : undefined}
        />
      ))}
      {/* 축선 */}
      {Array.from({ length: 6 }, (_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#cbd5e1" strokeWidth={0.9} />;
      })}
      {/* 데이터 영역 */}
      <polygon
        points={dataPoly}
        fill="rgba(79, 70, 229, 0.24)"
        stroke="#4f46e5"
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      {values.map((v, i) => {
        const [x, y] = pt(i, Math.max(0.08, Math.min(1, v / 100)));
        return <circle key={i} cx={x} cy={y} r={3.5} fill="#4f46e5" stroke="#fff" strokeWidth={1.5} />;
      })}
      {/* 축 라벨 */}
      {labels.map((lbl, i) => {
        const [x, y] = pt(i, 1.24);
        return (
          <text
            key={lbl}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-slate-700 font-bold"
            style={{ fontSize: '9.5px' }}
          >
            {lbl} ({Math.round(values[i])})
          </text>
        );
      })}
    </svg>
  );
}

/** 랭킹 가로 막대 차트 카드 */
function RankingBarCard({
  title,
  icon,
  items,
  unit,
  barColor,
  onSelectPlayer,
}: {
  title: string;
  icon: React.ReactNode;
  items: Array<{ name: string; grade: string; value: number; sub?: string }>;
  unit: string;
  barColor: string;
  onSelectPlayer: (name: string) => void;
}) {
  const maxVal = Math.max(1, ...items.map((x) => x.value));
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
      <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
        {icon}
        <span>{title}</span>
      </div>
      {items.length === 0 ? (
        <div className="py-6 text-center text-xs font-bold text-slate-400">
          경기 기록이 쌓이면 자동으로 표시됩니다.
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <button
              key={item.name}
              type="button"
              onClick={() => onSelectPlayer(item.name)}
              className="w-full text-left group"
            >
              <div className="flex items-center justify-between text-xs mb-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-4 h-4 rounded text-[10px] font-black inline-flex items-center justify-center shrink-0 ${
                      idx === 0
                        ? 'bg-amber-400 text-slate-950'
                        : idx === 1
                        ? 'bg-slate-300 text-slate-800'
                        : idx === 2
                        ? 'bg-orange-200 text-orange-900'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="font-black text-slate-900 group-hover:text-indigo-700 truncate">
                    {item.name}
                  </span>
                  {item.grade && (
                    <span className="text-[10px] font-bold text-blue-600 shrink-0">{item.grade}</span>
                  )}
                </div>
                <div className="font-black text-slate-800 shrink-0">
                  {item.value}
                  <span className="text-[10px] font-bold text-slate-500 ml-0.5">{unit}</span>
                  {item.sub && (
                    <span className="text-[10px] font-semibold text-slate-400 ml-1">{item.sub}</span>
                  )}
                </div>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                  style={{ width: `${Math.max(8, Math.round((item.value / maxVal) * 100))}%` }}
                />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ClubAnalyticsDashboard({
  clubSlug,
  clubName,
  currentBoardSlug,
  dataset,
  groupScores,
  bracketScores,
  members,
  isOfficer,
  onSettleCurrentToDb,
}: ClubAnalyticsDashboardProps) {
  const [subTab, setSubTab] = useState<'overview' | 'player' | 'h2h'>('overview');
  const [dbData, setDbData] = useState<ClubCumulativeDbData | null>(null);
  const [loadingDb, setLoadingDb] = useState(false);
  const [settling, setSettling] = useState(false);

  const [playerQuery, setPlayerQuery] = useState('');
  const [selectedPlayerName, setSelectedPlayerName] = useState<string>('');
  const [h2hA, setH2hA] = useState('');
  const [h2hB, setH2hB] = useState('');

  const refreshDb = async () => {
    setLoadingDb(true);
    const data = await loadClubCumulativeStats(clubSlug);
    setDbData(data);
    setLoadingDb(false);
  };

  useEffect(() => {
    void refreshDb();
  }, [clubSlug]);

  // 오늘 라이브 리그 데이터 분석
  const todayAnalytics = useMemo(
    () =>
      computeBoardAnalytics(
        dataset,
        { 'club-main': groupScores },
        { 'club-main': bracketScores }
      ),
    [dataset, groupScores, bracketScores]
  );

  // DB 역대 정산 데이터 + 오늘 실시간 데이터 통합 집계 (중복 board_slug 자동 제거!)
  const { players, totalLeagues, totalMatches, allH2H } = useMemo(() => {
    const gradeByName = new Map(members.map((m) => [m.name, m.grade]));
    const pMap = new Map<string, AggregatedClubPlayer>();
    const leagueSet = new Set<string>();
    const combinedH2H: Array<{
      slug: string;
      date: string;
      kind: 'group' | 'bracket';
      roundLabel: string;
      p1: string;
      p2: string;
      s1: number;
      s2: number;
      isCoChampion: boolean;
    }> = [];

    const ensureP = (name: string, grade?: string) => {
      let p = pMap.get(name);
      if (!p) {
        p = {
          name,
          grade: grade || gradeByName.get(name) || '',
          attendCount: 0,
          played: 0,
          wins: 0,
          losses: 0,
          setsWon: 0,
          setsLost: 0,
          bracketPlayed: 0,
          bracketWins: 0,
          titles: 0,
          runnerUps: 0,
          thirds: 0,
          points: 0,
          winRate: 0,
          setWinRate: 0,
          bracketWinRate: 0,
          opponents: new Map(),
        };
        pMap.set(name, p);
      }
      return p;
    };

    const addOpponentRecord = (
      aName: string,
      bName: string,
      sA: number,
      sB: number,
      isBracket: boolean,
      isCoChampion: boolean
    ) => {
      if (isCoChampion) return;
      const pA = ensureP(aName);
      const pB = ensureP(bName);
      const aWon = sA > sB;

      if (isBracket) {
        pA.bracketPlayed++;
        pB.bracketPlayed++;
        if (aWon) pA.bracketWins++;
        else pB.bracketWins++;
      }

      const upd = (me: AggregatedClubPlayer, oppName: string, myS: number, opS: number, won: boolean) => {
        let o = me.opponents.get(oppName);
        if (!o) {
          o = { oppName, played: 0, wins: 0, losses: 0, setsWon: 0, setsLost: 0 };
          me.opponents.set(oppName, o);
        }
        o.played++;
        if (won) o.wins++;
        else o.losses++;
        o.setsWon += myS;
        o.setsLost += opS;
      };
      upd(pA, bName, sA, sB, aWon);
      upd(pB, aName, sB, sA, !aWon);
    };

    // 1. DB에 저장된 과거 리그(오늘 slug 제외 -> 오늘은 라이브 데이터 우선!)
    if (dbData?.connected) {
      for (const r of dbData.playerRows) {
        if (r.board_slug === currentBoardSlug) continue;
        leagueSet.add(r.board_slug);
        const p = ensureP(r.player_name, r.grade);
        p.attendCount++;
        p.played += r.played;
        p.wins += r.wins;
        p.losses += r.losses;
        p.setsWon += r.sets_won;
        p.setsLost += r.sets_lost;
        p.points += 1 + r.wins; // 출석 1점 + 승당 1점
      }
      for (const pl of dbData.placements) {
        if (pl.board_slug === currentBoardSlug) continue;
        leagueSet.add(pl.board_slug);
        const p = ensureP(pl.entry_name);
        if (pl.placement === '우승' || pl.placement === '공동우승') {
          p.titles++;
          p.points += 5;
        } else if (pl.placement === '준우승') {
          p.runnerUps++;
          p.points += 3;
        } else if (pl.placement === '공동 3등' || pl.placement === '4강') {
          p.thirds++;
          p.points += 2;
        }
      }
      for (const h of dbData.h2hRows) {
        if (h.board_slug === currentBoardSlug) continue;
        combinedH2H.push({
          slug: h.board_slug,
          date: h.match_date,
          kind: h.kind,
          roundLabel: h.round_label,
          p1: h.p1_name,
          p2: h.p2_name,
          s1: h.s1,
          s2: h.s2,
          isCoChampion: h.is_co_champion,
        });
        addOpponentRecord(h.p1_name, h.p2_name, h.s1, h.s2, h.kind === 'bracket', h.is_co_champion);
      }
    }

    // 2. 오늘 라이브 리그 데이터 합산
    const todayHasMatches = todayAnalytics.h2hLogs.length > 0;
    if (todayHasMatches || todayAnalytics.playerStats.length > 0) {
      leagueSet.add(currentBoardSlug);
      for (const ps of todayAnalytics.playerStats) {
        const p = ensureP(ps.name, ps.grade);
        p.attendCount++;
        p.played += ps.played;
        p.wins += ps.wins;
        p.losses += ps.losses;
        p.setsWon += ps.setsWon;
        p.setsLost += ps.setsLost;
        p.points += 1 + ps.wins;
        if (ps.bestPlacement === '우승' || ps.bestPlacement === '공동우승') {
          p.titles++;
          p.points += 5;
        } else if (ps.bestPlacement === '준우승') {
          p.runnerUps++;
          p.points += 3;
        } else if (ps.bestPlacement === '공동 3등') {
          p.thirds++;
          p.points += 2;
        }
      }
      for (const h of todayAnalytics.h2hLogs as H2HMatchRecord[]) {
        combinedH2H.push({
          slug: currentBoardSlug,
          date: dataset.matchDate,
          kind: h.kind,
          roundLabel: h.roundLabel,
          p1: h.p1Name,
          p2: h.p2Name,
          s1: h.s1,
          s2: h.s2,
          isCoChampion: h.isCoChampion,
        });
        addOpponentRecord(h.p1Name, h.p2Name, h.s1, h.s2, h.kind === 'bracket', h.isCoChampion);
      }
    }

    const list = Array.from(pMap.values())
      .map((p) => {
        const totalSets = p.setsWon + p.setsLost;
        return {
          ...p,
          winRate: p.played > 0 ? Math.round((p.wins / p.played) * 1000) / 10 : 0,
          setWinRate: totalSets > 0 ? Math.round((p.setsWon / totalSets) * 1000) / 10 : 0,
          bracketWinRate:
            p.bracketPlayed > 0 ? Math.round((p.bracketWins / p.bracketPlayed) * 1000) / 10 : 0,
        };
      })
      .sort((a, b) => b.points - a.points || b.titles - a.titles || b.winRate - a.winRate);

    return {
      players: list,
      totalLeagues: Math.max(1, leagueSet.size),
      totalMatches: combinedH2H.length,
      allH2H: combinedH2H,
    };
  }, [dbData, todayAnalytics, currentBoardSlug, dataset.matchDate, members]);

  const activePlayer = useMemo(() => {
    if (selectedPlayerName) {
      const found = players.find((p) => p.name === selectedPlayerName);
      if (found) return found;
    }
    return players[0] || null;
  }, [players, selectedPlayerName]);

  const filteredPlayers = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    return players.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.grade.toLowerCase().includes(q)
    );
  }, [players, playerQuery]);

  const h2hMatches = useMemo(() => {
    if (!h2hA || !h2hB || h2hA === h2hB) return [];
    return allH2H.filter(
      (m) => (m.p1 === h2hA && m.p2 === h2hB) || (m.p1 === h2hB && m.p2 === h2hA)
    );
  }, [allH2H, h2hA, h2hB]);

  const h2hSummary = useMemo(() => {
    let aW = 0;
    let bW = 0;
    let aS = 0;
    let bS = 0;
    h2hMatches.forEach((m) => {
      if (m.isCoChampion) return;
      const direct = m.p1 === h2hA;
      const sa = direct ? m.s1 : m.s2;
      const sb = direct ? m.s2 : m.s1;
      aS += sa;
      bS += sb;
      if (sa > sb) aW++;
      else if (sb > sa) bW++;
    });
    return { aW, bW, aS, bS };
  }, [h2hMatches, h2hA]);

  const topPoints = players.slice(0, 8).map((p) => ({
    name: p.name,
    grade: p.grade,
    value: p.points,
    sub: `(${p.wins}승${p.losses}패)`,
  }));
  const topWinRate = [...players]
    .filter((p) => p.played >= 2)
    .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins)
    .slice(0, 8)
    .map((p) => ({
      name: p.name,
      grade: p.grade,
      value: p.winRate,
      sub: `(${p.wins}/${p.played})`,
    }));
  const topTitles = [...players]
    .filter((p) => p.titles + p.runnerUps + p.thirds > 0)
    .sort((a, b) => b.titles - a.titles || b.runnerUps - a.runnerUps || b.thirds - a.thirds)
    .slice(0, 8)
    .map((p) => ({
      name: p.name,
      grade: p.grade,
      value: p.titles,
      sub: `(준${p.runnerUps}·3등${p.thirds})`,
    }));
  const topAttend = [...players]
    .sort((a, b) => b.attendCount - a.attendCount || b.played - a.played)
    .slice(0, 8)
    .map((p) => ({
      name: p.name,
      grade: p.grade,
      value: p.attendCount,
      sub: `(${p.played}경기)`,
    }));

  const jumpToPlayer = (name: string) => {
    setSelectedPlayerName(name);
    setSubTab('player');
  };

  const handleSettle = async () => {
    setSettling(true);
    await onSettleCurrentToDb();
    await refreshDb();
    setSettling(false);
  };

  return (
    <div className="space-y-4">
      {/* 대시보드 상단 바 */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-4 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-base md:text-lg font-black flex items-center gap-2">
            📊 {clubName} 통합 대시보드
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-200">
              누적 {totalLeagues}회 리그 · {totalMatches}경기
            </span>
          </div>
          <div className="text-xs text-slate-300 font-semibold mt-0.5">
            DB에 정산된 역대 리그 기록 + 오늘 실시간 경기 결과가 자동으로 통합 집계됩니다.
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refreshDb}
            disabled={loadingDb}
            className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDb ? 'animate-spin' : ''}`} /> 새로고침
          </button>
          {isOfficer && (
            <button
              type="button"
              onClick={handleSettle}
              disabled={settling}
              className="h-9 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow"
            >
              <Database className="w-3.5 h-3.5" />
              {settling ? 'DB 정산 중...' : '오늘 리그 마감 · DB 누적 정산'}
            </button>
          )}
        </div>
      </div>

      {/* 핵심 KPI 4종 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-slate-500">누적 리그 · 총 경기</div>
          <div className="text-xl font-black text-slate-900 mt-0.5">
            {totalLeagues}회 <span className="text-sm text-indigo-600">({totalMatches}경기)</span>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-slate-500">🏆 종합 포인트 1위</div>
          <div className="text-xl font-black text-amber-600 mt-0.5 truncate">
            {players[0]?.name || '-'}{' '}
            {players[0] && <span className="text-xs font-bold text-slate-500">{players[0].points}점</span>}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-slate-500">🔥 최고 승률 (2경기↑)</div>
          <div className="text-xl font-black text-rose-600 mt-0.5 truncate">
            {topWinRate[0]?.name || '-'}{' '}
            {topWinRate[0] && (
              <span className="text-xs font-bold text-slate-500">{topWinRate[0].value}%</span>
            )}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-slate-500">📅 활동 회원 · 누적 기록</div>
          <div className="text-xl font-black text-emerald-700 mt-0.5">
            {players.length}명
          </div>
        </div>
      </div>

      {/* 대시보드 서브 탭 */}
      <div className="inline-flex bg-white border border-slate-200 p-1 rounded-xl gap-1 shadow-sm">
        {(
          [
            ['overview', '🏅 종합 랭킹 차트', TrendingUp],
            ['player', '🎯 개인 능력치 · 라이벌', Users],
            ['h2h', '⚔️ 1:1 상대전적 (H2H)', Swords],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`px-3.5 py-2 rounded-lg text-xs font-black inline-flex items-center gap-1.5 transition ${
              subTab === k
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: 종합 랭킹 차트 4종 */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <RankingBarCard
            title="⭐ 종합 포인트 TOP 8 (출석+승수+입상)"
            icon={<Award className="w-4 h-4 text-indigo-600" />}
            items={topPoints}
            unit="점"
            barColor="bg-indigo-600"
            onSelectPlayer={jumpToPlayer}
          />
          <RankingBarCard
            title="🔥 통산 매치 승률 TOP 8 (2경기 이상)"
            icon={<Flame className="w-4 h-4 text-rose-500" />}
            items={topWinRate}
            unit="%"
            barColor="bg-rose-500"
            onSelectPlayer={jumpToPlayer}
          />
          <RankingBarCard
            title="🏆 최다 우승 · 입상 TOP 8"
            icon={<Trophy className="w-4 h-4 text-amber-500" />}
            items={topTitles}
            unit="회"
            barColor="bg-amber-500"
            onSelectPlayer={jumpToPlayer}
          />
          <RankingBarCard
            title="📅 최다 출석 TOP 8"
            icon={<CalendarCheck className="w-4 h-4 text-emerald-600" />}
            items={topAttend}
            unit="회"
            barColor="bg-emerald-500"
            onSelectPlayer={jumpToPlayer}
          />
        </div>
      )}

      {/* SUB-TAB 2: 개인 능력치 레이더 + 라이벌 분석 */}
      {subTab === 'player' && (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
          {/* 왼쪽 선수 리스트 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-col max-h-[540px]">
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder="회원 검색..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-300 text-xs font-bold outline-none focus:border-indigo-600"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredPlayers.map((p, idx) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setSelectedPlayerName(p.name)}
                  className={`w-full px-2.5 py-2 text-left flex items-center justify-between text-xs rounded-lg transition ${
                    activePlayer?.name === p.name
                      ? 'bg-indigo-50 text-indigo-900 font-black'
                      : 'hover:bg-slate-50 text-slate-700 font-bold'
                  }`}
                >
                  <span className="truncate">
                    <span className="text-[10px] text-slate-400 mr-1.5">{idx + 1}.</span>
                    {p.name}{' '}
                    <span className="text-[10px] text-blue-600">{p.grade}</span>
                  </span>
                  <span className="text-[11px] font-black text-indigo-700 shrink-0">
                    {p.points}점
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 오른쪽 상세 프로파일 & 6각 레이더 */}
          {activePlayer ? (
            <div className="space-y-3.5">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl font-black text-slate-900">{activePlayer.name}</span>
                      {activePlayer.grade && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-black">
                          자체 {activePlayer.grade}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 mt-0.5">
                      출석 {activePlayer.attendCount}회 / {totalLeagues}회 · 종합 {activePlayer.points}점
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <div className="text-[10px] font-bold text-slate-500">통산 전적</div>
                      <div className="text-sm font-black text-slate-900">
                        {activePlayer.wins}승 {activePlayer.losses}패
                      </div>
                      <div className="text-[11px] font-extrabold text-indigo-600">
                        {activePlayer.winRate}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <div className="text-[10px] font-bold text-slate-500">세트 득실</div>
                      <div className="text-sm font-black text-slate-900">
                        {activePlayer.setsWon}:{activePlayer.setsLost}
                      </div>
                      <div className="text-[11px] font-extrabold text-emerald-600">
                        {activePlayer.setWinRate}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-center">
                      <div className="text-[10px] font-bold text-amber-800">입상 기록</div>
                      <div className="text-sm font-black text-amber-900">
                        🏆{activePlayer.titles} 🥈{activePlayer.runnerUps} 🥉{activePlayer.thirds}
                      </div>
                    </div>
                  </div>

                  {/* 주요 라이벌 3종 자동 추출 */}
                  {(() => {
                    const opps = Array.from(activePlayer.opponents.values());
                    const mostPlayed = [...opps].sort((a, b) => b.played - a.played)[0];
                    const bestOpp = [...opps]
                      .filter((o) => o.wins > 0)
                      .sort((a, b) => b.wins / b.played - a.wins / a.played || b.wins - a.wins)[0];
                    const nemesis = [...opps]
                      .filter((o) => o.losses > 0)
                      .sort((a, b) => b.losses / b.played - a.losses / a.played || b.losses - a.losses)[0];

                    return (
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <div className="p-2 rounded-lg bg-indigo-50/70 border border-indigo-100">
                          <div className="text-[10px] font-bold text-indigo-600">최다 맞대결</div>
                          <div className="font-black text-slate-900 truncate">
                            {mostPlayed ? `${mostPlayed.oppName} (${mostPlayed.played}전)` : '-'}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
                          <div className="text-[10px] font-bold text-emerald-700">최고 승률 상대</div>
                          <div className="font-black text-slate-900 truncate">
                            {bestOpp ? `${bestOpp.oppName} (${bestOpp.wins}승)` : '-'}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-rose-50/70 border border-rose-100">
                          <div className="text-[10px] font-bold text-rose-600">주의 라이벌(천적)</div>
                          <div className="font-black text-slate-900 truncate">
                            {nemesis ? `${nemesis.oppName} (${nemesis.losses}패)` : '-'}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* 6각형 능력치 레이더 차트 */}
                <div>
                  <div className="text-[11px] font-black text-center text-slate-500 mb-1">
                    6각형 종합 능력치 분석
                  </div>
                  <HexRadarChart
                    labels={[
                      '출석 성실도',
                      '매치 승률',
                      '세트 득실률',
                      '본선 승률',
                      '입상 비율',
                      '득점력',
                    ]}
                    values={[
                      Math.min(100, Math.round((activePlayer.attendCount / totalLeagues) * 100)),
                      activePlayer.winRate,
                      activePlayer.setWinRate,
                      activePlayer.bracketWinRate,
                      Math.min(
                        100,
                        Math.round(
                          ((activePlayer.titles + activePlayer.runnerUps + activePlayer.thirds) /
                            Math.max(1, activePlayer.attendCount)) *
                            100
                        )
                      ),
                      Math.min(
                        100,
                        Math.round((activePlayer.points / Math.max(1, activePlayer.attendCount) / 10) * 100)
                      ),
                    ]}
                  />
                </div>
              </div>

              {/* 상대별 전적 표 */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="text-xs font-black text-slate-900 mb-2">
                  상대별 전적표 ({activePlayer.opponents.size}명과 대결)
                </div>
                {activePlayer.opponents.size === 0 ? (
                  <div className="py-6 text-center text-xs font-bold text-slate-400">
                    아직 대결 기록이 없습니다.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {Array.from(activePlayer.opponents.values())
                      .sort((a, b) => b.played - a.played)
                      .map((o) => {
                        const wr = Math.round((o.wins / o.played) * 100);
                        return (
                          <button
                            key={o.oppName}
                            type="button"
                            onClick={() => {
                              setH2hA(activePlayer.name);
                              setH2hB(o.oppName);
                              setSubTab('h2h');
                            }}
                            className="p-2.5 rounded-xl border border-slate-200 hover:border-indigo-400 bg-slate-50/50 text-left flex items-center justify-between text-xs transition"
                          >
                            <span className="font-black text-slate-900 truncate">vs {o.oppName}</span>
                            <span
                              className={`font-black shrink-0 ${
                                wr >= 50 ? 'text-indigo-700' : 'text-rose-600'
                              }`}
                            >
                              {o.wins}승 {o.losses}패 ({wr}%)
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-10 text-center text-xs font-bold text-slate-400 bg-white rounded-2xl border border-slate-200">
              표시할 회원 기록이 없습니다.
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: 1:1 상대전적 (H2H) */}
      {subTab === 'h2h' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-black text-slate-500 mb-1">회원 A</label>
              <select
                value={h2hA}
                onChange={(e) => setH2hA(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-black bg-white"
              >
                <option value="">-- 회원 A 선택 --</option>
                {players.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} {p.grade} ({p.wins}승{p.losses}패)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-500 mb-1">회원 B</label>
              <select
                value={h2hB}
                onChange={(e) => setH2hB(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-black bg-white"
              >
                <option value="">-- 회원 B 선택 --</option>
                {players.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} {p.grade} ({p.wins}승{p.losses}패)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {h2hA && h2hB && h2hA !== h2hB ? (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-slate-900 text-white grid grid-cols-3 items-center text-center">
                <div className="text-base font-black">{h2hA}</div>
                <div>
                  <div className="text-2xl font-black text-amber-400">
                    {h2hSummary.aW} : {h2hSummary.bW}
                  </div>
                  <div className="text-[11px] font-bold text-slate-300">
                    세트 {h2hSummary.aS} : {h2hSummary.bS} ({h2hMatches.length}전)
                  </div>
                </div>
                <div className="text-base font-black">{h2hB}</div>
              </div>

              {h2hMatches.length === 0 ? (
                <div className="p-6 text-center text-xs font-bold text-slate-400 border border-dashed border-slate-300 rounded-xl">
                  두 회원의 맞대결 기록이 없습니다.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {h2hMatches.map((m, idx) => (
                    <div
                      key={`${m.slug}-${idx}`}
                      className="px-3 py-2 rounded-xl border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold text-slate-500">
                        {m.date} · {m.roundLabel}
                      </span>
                      <span className="font-black text-slate-900">
                        {m.p1}{' '}
                        <span className="text-rose-600">
                          {m.isCoChampion ? '공동우승' : `${m.s1} : ${m.s2}`}
                        </span>{' '}
                        {m.p2}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 text-center text-xs font-bold text-slate-400 border border-dashed border-slate-300 rounded-xl">
              두 회원을 선택하면 역대 리그 통산 상대전적과 모든 맞대결 기록을 바로 확인할 수 있습니다.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
