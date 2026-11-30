// v2/app/src/components/club/ClubAnalyticsDashboard.tsx
// 기존 대덕밸리 index.html(#tab-dashboard-view) + dashboard.js 5단 구조를 그대로 계승한
// 멀티 동호회 공용 누적 통계 대시보드 (pingpong_v2 정규화 테이블 + 오늘 실시간 경기 자동 합산)
// 1) 상단 헤더 + 3대 KPI (총 대회 수 · 총 기록 경기 수 · 참가 선수 수)
// 2) 종합 랭킹 4종 세로 막대 차트 (최다 우승[상위부·전체] · 최다 출석 · 하위부 최다 우승 · 하위부 최다 준우승)
// 3) 선수별 기록 분석 (좌: 검색·정렬4종·목록 / 우: 프로필 + [대회별 점수·누적 추이 / 6각 능력치] + [주요 상대별 전적] + [상대별 상세 전적표 & 맞대결 펼침])
// 4) 하단 1:1 상대 전적 비교

import { useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  Database,
  Search,
  Swords,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import {
  loadClubCumulativeStats,
  type ClubCumulativeDbData,
} from '../../core/boardRepository';
import { computeBoardAnalytics } from '../../core/engine/analyticsEngine';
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

interface OppMatchItem {
  date: string;
  stage: string;
  myScore: number;
  opScore: number;
  isWin: boolean;
}

interface OppRecord {
  oppName: string;
  coAttend: number;
  played: number;
  wins: number;
  losses: number;
  setsWon: number;
  setsLost: number;
  matches: OppMatchItem[];
}

interface TourneyHistoryItem {
  slug: string;
  date: string;
  points: number;
  cumulativePoints: number;
  detail: string;
  dayWin: number;
  dayLose: number;
}

interface AggregatedPlayer {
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
  upperWins: number;
  upperRunners: number;
  upperSemis: number;
  lowerWins: number;
  lowerRunners: number;
  totalPoints: number;
  winRate: number;
  setWinRate: number;
  bracketWinRate: number;
  tourneyHistory: TourneyHistoryItem[];
  opponents: Map<string, OppRecord>;
}

interface CombinedMatchRow {
  slug: string;
  date: string;
  kind: 'group' | 'bracket';
  roundLabel: string;
  p1: string;
  p2: string;
  s1: number;
  s2: number;
  isCoChampion: boolean;
}

/** 6각형 능력치 레이더 차트 (순수 SVG) */
function HexRadarChart({
  values,
  labels,
}: {
  values: [number, number, number, number, number, number];
  labels: [string, string, string, string, string, string];
}) {
  const cx = 140;
  const cy = 115;
  const R = 74;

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
    <svg viewBox="0 0 280 230" className="w-full h-56 select-none">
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
      {Array.from({ length: 6 }, (_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#cbd5e1" strokeWidth={0.9} />;
      })}
      <polygon
        points={dataPoly}
        fill="rgba(30, 64, 175, 0.22)"
        stroke="#1e40af"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      {values.map((v, i) => {
        const [x, y] = pt(i, Math.max(0.08, Math.min(1, v / 100)));
        return <circle key={i} cx={x} cy={y} r={3.5} fill="#1e40af" stroke="#fff" strokeWidth={1.5} />;
      })}
      {labels.map((lbl, i) => {
        const [x, y] = pt(i, 1.24);
        return (
          <text
            key={lbl}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="10.5"
            fontWeight="800"
            fill="#334155"
          >
            {lbl} ({Math.round(values[i])})
          </text>
        );
      })}
    </svg>
  );
}

/** index.html 명예의 전당 4종 세로 막대 차트 (상위 10명 · 막대 클릭 시 선수 선택!) */
function VerticalRankingChart({
  title,
  sub,
  items,
  unit,
  barColor,
  selectedName,
  onSelectPlayer,
}: {
  title: string;
  sub?: string;
  items: { name: string; value: number }[];
  unit: string;
  barColor: string;
  selectedName: string;
  onSelectPlayer: (name: string) => void;
}) {
  const top10 = items.slice(0, 10);
  const maxVal = Math.max(...top10.map((i) => i.value), 1);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      <div className="px-4 py-2.5 border-b border-slate-100 flex items-baseline gap-1.5">
        <h3 className="text-xs sm:text-sm font-black text-slate-900">{title}</h3>
        {sub && <span className="text-[11px] font-bold text-slate-400">{sub}</span>}
      </div>

      {top10.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs font-bold text-slate-400">
          아직 기록이 없습니다.
        </div>
      ) : (
        <div className="px-2.5 sm:px-3.5 pt-4 pb-3 h-48 sm:h-52 flex items-end gap-1 sm:gap-1.5">
          {top10.map((it, idx) => {
            const pct = Math.max(10, Math.round((it.value / maxVal) * 100));
            const isSel = it.name === selectedName;
            return (
              <button
                key={`${it.name}-${idx}`}
                type="button"
                onClick={() => onSelectPlayer(it.name)}
                className="flex-1 min-w-0 h-full flex flex-col items-center justify-end group cursor-pointer"
                title={`${it.name}: ${it.value}${unit} (클릭하여 상세 분석 보기)`}
              >
                <span className="text-[10px] font-black text-slate-700 mb-1 leading-none">
                  {it.value}
                </span>
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[28px] rounded-t-md transition-all duration-300 ${
                      isSel
                        ? 'bg-amber-500 ring-2 ring-amber-300'
                        : `${barColor} opacity-90 group-hover:opacity-100`
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span
                  className={`mt-1.5 text-[10px] sm:text-[11px] font-extrabold truncate w-full text-center ${
                    isSel ? 'text-indigo-700' : 'text-slate-600 group-hover:text-slate-950'
                  }`}
                >
                  {it.name}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 대회별 점수 & 누적 추이 차트 (복합 / 꺾은선 / 막대 — 순수 SVG) */
function ScoreTrendChart({
  history,
  mode,
}: {
  history: TourneyHistoryItem[];
  mode: 'combo' | 'line' | 'bar';
}) {
  if (history.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs font-bold text-slate-400">
        대회 참가 이력이 없습니다.
      </div>
    );
  }

  // 최근 18회차까지 깔끔히 표시
  const slice = history.slice(-18);
  const W = 440;
  const H = 210;
  const padL = 32;
  const padR = 36;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxDay = Math.max(...slice.map((h) => h.points), 8);
  const maxCum = Math.max(...slice.map((h) => h.cumulativePoints), 10);
  const stepX = slice.length > 1 ? plotW / slice.length : plotW;
  const barW = Math.min(18, Math.max(6, stepX * 0.55));

  const xOf = (i: number) => padL + stepX * i + stepX / 2;
  const yDay = (v: number) => padT + plotH - (v / maxDay) * plotH;
  const yCum = (v: number) => padT + plotH - (v / maxCum) * plotH;

  const cumLinePoints = slice.map((h, i) => `${xOf(i)},${yCum(h.cumulativePoints)}`).join(' ');
  const dayLinePoints = slice.map((h, i) => `${xOf(i)},${yDay(h.points)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 select-none">
      {/* 가로 가이드선 */}
      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const y = padT + plotH * (1 - r);
        return (
          <g key={r}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeWidth={0.8} />
            <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b">
              {Math.round(maxDay * r)}
            </text>
            {mode !== 'bar' && (
              <text x={W - padR + 5} y={y + 3} textAnchor="start" fontSize="9" fill="#1d4ed8">
                {Math.round(maxCum * r)}
              </text>
            )}
          </g>
        );
      })}

      {/* 당일 획득 점수 막대 (combo / bar) */}
      {(mode === 'combo' || mode === 'bar') &&
        slice.map((h, i) => {
          const x = xOf(i) - barW / 2;
          const y = yDay(h.points);
          const bh = padT + plotH - y;
          return (
            <g key={`b-${h.slug}-${i}`}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(2, bh)}
                rx={3}
                fill="#93c5fd"
                stroke="#3b82f6"
                strokeWidth={0.7}
              >
                <title>{`${h.date} · +${h.points}점 (${h.detail}) · 누적 ${h.cumulativePoints}점`}</title>
              </rect>
            </g>
          );
        })}

      {/* 누적 추이 꺾은선 (combo / line) */}
      {(mode === 'combo' || mode === 'line') && (
        <>
          <polyline
            fill="none"
            stroke="#1e40af"
            strokeWidth={2.2}
            strokeLinejoin="round"
            points={mode === 'line' ? cumLinePoints : cumLinePoints}
          />
          {slice.map((h, i) => (
            <circle
              key={`c-${h.slug}-${i}`}
              cx={xOf(i)}
              cy={yCum(h.cumulativePoints)}
              r={3}
              fill="#1e40af"
              stroke="#fff"
              strokeWidth={1.2}
            >
              <title>{`${h.date} · 누적 ${h.cumulativePoints}점 (+${h.points}점, ${h.dayWin}승${h.dayLose}패)`}</title>
            </circle>
          ))}
        </>
      )}

      {mode === 'line' && (
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth={1.6}
          strokeDasharray="3 2"
          points={dayLinePoints}
        />
      )}

      {/* X축 날짜 라벨 (MM-DD) */}
      {slice.map((h, i) => {
        const showEvery = slice.length > 10 ? 2 : 1;
        if (i % showEvery !== 0 && i !== slice.length - 1) return null;
        return (
          <text
            key={`x-${h.slug}-${i}`}
            x={xOf(i)}
            y={H - 12}
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="700"
            fill="#64748b"
          >
            {h.date.slice(5)}
          </text>
        );
      })}
    </svg>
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
  const [dbData, setDbData] = useState<ClubCumulativeDbData | null>(null);
  const [loadingDb, setLoadingDb] = useState(false);
  const [settling, setSettling] = useState(false);

  const [playerQuery, setPlayerQuery] = useState('');
  const [sortMode, setSortMode] = useState<'points' | 'winrate' | 'attend' | 'name'>('points');
  const [selectedPlayerName, setSelectedPlayerName] = useState<string>('');
  const [mobileListOpen, setMobileListOpen] = useState<boolean>(false);

  const [scoreChartType, setScoreChartType] = useState<'combo' | 'line' | 'bar' | 'radar'>('combo');
  const [oppChartType, setOppChartType] = useState<'stackedBar' | 'winRateBar'>('stackedBar');
  const [oppFilter, setOppFilter] = useState('');
  const [expandedOppName, setExpandedOppName] = useState<string | null>(null);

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

  // 오늘 라이브 경기 분석 (DB에 이미 정산된 동일 board_slug가 있으면 중복 합산 방지)
  const todayAnalytics = useMemo(
    () =>
      computeBoardAnalytics(
        dataset,
        { 'club-main': groupScores },
        { 'club-main': bracketScores }
      ),
    [dataset, groupScores, bracketScores]
  );

  // DB 역대 정산 데이터 + 오늘 실시간 데이터 통합 집계 (dashboard.js 규칙 100% 동일!)
  const { players, totalLeagues, totalMatches, allH2H } = useMemo(() => {
    const gradeByName = new Map(members.map((m) => [m.name, m.grade]));
    const pMap = new Map<string, AggregatedPlayer>();
    const leagueMeta = new Map<string, string>(); // slug -> match_date
    const attendeesBySlug = new Map<string, Set<string>>();
    const dayWinLoseBySlug = new Map<string, Map<string, { win: number; lose: number }>>();
    const dayPointsBySlug = new Map<string, Map<string, { pts: number; details: string[] }>>();
    const combinedH2H: CombinedMatchRow[] = [];

    const ensureP = (name: string, grade?: string): AggregatedPlayer => {
      let p = pMap.get(name);
      if (!p) {
        p = {
          name,
          grade: gradeByName.get(name) || grade || '',
          attendCount: 0,
          played: 0,
          wins: 0,
          losses: 0,
          setsWon: 0,
          setsLost: 0,
          bracketPlayed: 0,
          bracketWins: 0,
          upperWins: 0,
          upperRunners: 0,
          upperSemis: 0,
          lowerWins: 0,
          lowerRunners: 0,
          totalPoints: 0,
          winRate: 0,
          setWinRate: 0,
          bracketWinRate: 0,
          tourneyHistory: [],
          opponents: new Map(),
        };
        pMap.set(name, p);
      } else if (!p.grade && (gradeByName.get(name) || grade)) {
        p.grade = gradeByName.get(name) || grade || '';
      }
      return p;
    };

    const ensureOpp = (p: AggregatedPlayer, oppName: string): OppRecord => {
      let o = p.opponents.get(oppName);
      if (!o) {
        o = {
          oppName,
          coAttend: 0,
          played: 0,
          wins: 0,
          losses: 0,
          setsWon: 0,
          setsLost: 0,
          matches: [],
        };
        p.opponents.set(oppName, o);
      }
      return o;
    };

    const addAttendee = (slug: string, date: string, name: string) => {
      if (!leagueMeta.has(slug)) leagueMeta.set(slug, date);
      let set = attendeesBySlug.get(slug);
      if (!set) {
        set = new Set();
        attendeesBySlug.set(slug, set);
      }
      set.add(name);
      let dpm = dayPointsBySlug.get(slug);
      if (!dpm) {
        dpm = new Map();
        dayPointsBySlug.set(slug, dpm);
      }
      if (!dpm.has(name)) {
        dpm.set(name, { pts: 2, details: ['참가(+2)'] });
      }
    };

    const addDayBonus = (slug: string, date: string, name: string, bonus: number, label: string) => {
      addAttendee(slug, date, name);
      const item = dayPointsBySlug.get(slug)!.get(name)!;
      item.pts += bonus;
      item.details.push(`${label}(+${bonus})`);
    };

    const bumpDayWL = (slug: string, name: string, isWin: boolean) => {
      let dm = dayWinLoseBySlug.get(slug);
      if (!dm) {
        dm = new Map();
        dayWinLoseBySlug.set(slug, dm);
      }
      const cur = dm.get(name) || { win: 0, lose: 0 };
      if (isWin) cur.win++;
      else cur.lose++;
      dm.set(name, cur);
    };

    const dbSlugs = new Set<string>();
    if (dbData?.connected) {
      // 1) 개인 참가 및 회차 기록
      dbData.playerRows.forEach((r) => {
        dbSlugs.add(r.board_slug);
        ensureP(r.player_name, r.grade);
        addAttendee(r.board_slug, r.match_date, r.player_name);
      });

      // 2) 입상 기록 (상위부/하위부/전체부 구분 + dashboard.js 포인트 공식 100% 동일)
      dbData.placements.forEach((r) => {
        dbSlugs.add(r.board_slug);
        const p = ensureP(r.entry_name);
        const isLower = r.div_id === 'club-lower' || r.div_title.includes('하위');
        const isFull = r.div_id === 'club-full' || r.div_title.includes('전체');
        const isWin = r.placement === '우승' || r.placement === '공동우승';
        const isRunner = r.placement === '준우승';
        const isSemi = r.placement === '공동 3등' || r.placement === '4강';

        if (isLower) {
          if (isWin) {
            p.lowerWins++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 4, '하위 우승');
          } else if (isRunner) {
            p.lowerRunners++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 3, '하위 준우승');
          }
        } else if (isFull) {
          if (isWin) {
            p.upperWins++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 6, '전체 우승');
          } else if (isRunner) {
            p.upperRunners++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 5, '전체 준우승');
          } else if (isSemi) {
            p.upperSemis++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 4, '전체 4강');
          }
        } else {
          if (isWin) {
            p.upperWins++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 5, '상위 우승');
          } else if (isRunner) {
            p.upperRunners++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 4, '상위 준우승');
          } else if (isSemi) {
            p.upperSemis++;
            addDayBonus(r.board_slug, r.match_date, r.entry_name, 3, '상위 4강');
          }
        }
      });

      // 3) 맞대결 로그 (2,761경기 전체)
      dbData.h2hRows.forEach((m) => {
        dbSlugs.add(m.board_slug);
        addAttendee(m.board_slug, m.match_date, m.p1_name);
        addAttendee(m.board_slug, m.match_date, m.p2_name);
        combinedH2H.push({
          slug: m.board_slug,
          date: m.match_date,
          kind: m.kind,
          roundLabel: m.round_label,
          p1: m.p1_name,
          p2: m.p2_name,
          s1: m.s1,
          s2: m.s2,
          isCoChampion: m.is_co_champion,
        });
      });
    }

    // 오늘 진행 중인 라이브 경기 합산 (DB에 아직 없는 경우만)
    const todayHasMatches = todayAnalytics.h2hLogs.length > 0;
    if (todayHasMatches && !dbSlugs.has(currentBoardSlug)) {
      const todayDate = dataset.matchDate;
      todayAnalytics.playerStats.forEach((ps) => {
        ensureP(ps.name, ps.grade);
        addAttendee(currentBoardSlug, todayDate, ps.name);
      });
      todayAnalytics.h2hLogs.forEach((m) => {
        combinedH2H.push({
          slug: currentBoardSlug,
          date: todayDate,
          kind: m.kind,
          roundLabel: m.roundLabel,
          p1: m.p1Name,
          p2: m.p2Name,
          s1: m.s1,
          s2: m.s2,
          isCoChampion: m.isCoChampion,
        });
      });
    }

    // 4) 맞대결 로그 기반 승패·세트·상대전적 계산
    combinedH2H.forEach((m) => {
      if (m.isCoChampion) return;
      const p1 = ensureP(m.p1);
      const p2 = ensureP(m.p2);
      const p1Won = m.s1 > m.s2;
      const p2Won = m.s2 > m.s1;

      p1.played++;
      p2.played++;
      p1.setsWon += m.s1;
      p1.setsLost += m.s2;
      p2.setsWon += m.s2;
      p2.setsLost += m.s1;

      if (p1Won) {
        p1.wins++;
        p2.losses++;
      } else if (p2Won) {
        p2.wins++;
        p1.losses++;
      }

      if (m.kind === 'bracket') {
        p1.bracketPlayed++;
        p2.bracketPlayed++;
        if (p1Won) p1.bracketWins++;
        else if (p2Won) p2.bracketWins++;
      }

      bumpDayWL(m.slug, m.p1, p1Won);
      bumpDayWL(m.slug, m.p2, p2Won);

      const o12 = ensureOpp(p1, m.p2);
      o12.played++;
      if (p1Won) o12.wins++;
      else if (p2Won) o12.losses++;
      o12.setsWon += m.s1;
      o12.setsLost += m.s2;
      o12.matches.push({
        date: m.date,
        stage: m.roundLabel || (m.kind === 'group' ? '예선' : '본선'),
        myScore: m.s1,
        opScore: m.s2,
        isWin: p1Won,
      });

      const o21 = ensureOpp(p2, m.p1);
      o21.played++;
      if (p2Won) o21.wins++;
      else if (p1Won) o21.losses++;
      o21.setsWon += m.s2;
      o21.setsLost += m.s1;
      o21.matches.push({
        date: m.date,
        stage: m.roundLabel || (m.kind === 'group' ? '예선' : '본선'),
        myScore: m.s2,
        opScore: m.s1,
        isWin: p2Won,
      });
    });

    // 5) 회차별 날짜 오름차순으로 동반출전(coAttend) + 출석수 + 누적 점수 타임라인 구성
    const sortedSlugs = Array.from(leagueMeta.entries()).sort((a, b) =>
      a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])
    );

    sortedSlugs.forEach(([slug, date]) => {
      const attList = Array.from(attendeesBySlug.get(slug) || []);
      for (let i = 0; i < attList.length; i++) {
        const pA = ensureP(attList[i]);
        for (let j = i + 1; j < attList.length; j++) {
          const pB = ensureP(attList[j]);
          ensureOpp(pA, pB.name).coAttend++;
          ensureOpp(pB, pA.name).coAttend++;
        }
      }

      const dpm = dayPointsBySlug.get(slug);
      const dwl = dayWinLoseBySlug.get(slug);
      if (!dpm) return;
      dpm.forEach((val, nm) => {
        const p = ensureP(nm);
        p.attendCount++;
        p.totalPoints += val.pts;
        const wl = dwl?.get(nm) || { win: 0, lose: 0 };
        p.tourneyHistory.push({
          slug,
          date,
          points: val.pts,
          cumulativePoints: p.totalPoints,
          detail: val.details.join(', '),
          dayWin: wl.win,
          dayLose: wl.lose,
        });
      });
    });

    const list = Array.from(pMap.values()).map((p) => {
      const totalSets = p.setsWon + p.setsLost;
      return {
        ...p,
        winRate: p.played > 0 ? Math.round((p.wins / p.played) * 1000) / 10 : 0,
        setWinRate: totalSets > 0 ? Math.round((p.setsWon / totalSets) * 1000) / 10 : 0,
        bracketWinRate:
          p.bracketPlayed > 0 ? Math.round((p.bracketWins / p.bracketPlayed) * 1000) / 10 : 0,
      };
    });

    list.sort((a, b) => b.totalPoints - a.totalPoints || b.winRate - a.winRate || a.name.localeCompare(b.name, 'ko'));

    return {
      players: list,
      totalLeagues: sortedSlugs.length,
      totalMatches: combinedH2H.length,
      allH2H: combinedH2H.sort((a, b) => b.date.localeCompare(a.date)),
    };
  }, [dbData, todayAnalytics, currentBoardSlug, dataset.matchDate, members]);

  // 기본 선수 자동 선택
  useEffect(() => {
    if (players.length > 0 && (!selectedPlayerName || !players.some((p) => p.name === selectedPlayerName))) {
      setSelectedPlayerName(players[0].name);
    }
    if (players.length >= 2 && !h2hA && !h2hB) {
      setH2hA(players[0].name);
      setH2hB(players[1].name);
    }
  }, [players, selectedPlayerName, h2hA, h2hB]);

  // 4대 랭킹 데이터 (index.html과 100% 동일한 4종!)
  const rankUpperWins = useMemo(
    () =>
      players
        .filter((p) => p.upperWins > 0)
        .sort((a, b) => b.upperWins - a.upperWins || b.totalPoints - a.totalPoints)
        .map((p) => ({ name: p.name, value: p.upperWins })),
    [players]
  );

  const rankAttend = useMemo(
    () =>
      players
        .filter((p) => p.attendCount > 0)
        .sort((a, b) => b.attendCount - a.attendCount || b.totalPoints - a.totalPoints)
        .map((p) => ({ name: p.name, value: p.attendCount })),
    [players]
  );

  const rankLowerWins = useMemo(
    () =>
      players
        .filter((p) => p.lowerWins > 0)
        .sort((a, b) => b.lowerWins - a.lowerWins || b.totalPoints - a.totalPoints)
        .map((p) => ({ name: p.name, value: p.lowerWins })),
    [players]
  );

  const rankLowerRunners = useMemo(
    () =>
      players
        .filter((p) => p.lowerRunners > 0)
        .sort((a, b) => b.lowerRunners - a.lowerRunners || b.totalPoints - a.totalPoints)
        .map((p) => ({ name: p.name, value: p.lowerRunners })),
    [players]
  );

  // 좌측 선수 목록 필터 & 정렬 4종
  const sortedPlayerList = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    const filtered = players.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.grade.toLowerCase().includes(q)
    );
    return [...filtered].sort((a, b) => {
      if (sortMode === 'points')
        return b.totalPoints - a.totalPoints || b.winRate - a.winRate || a.name.localeCompare(b.name, 'ko');
      if (sortMode === 'winrate')
        return b.winRate - a.winRate || b.wins - a.wins || a.name.localeCompare(b.name, 'ko');
      if (sortMode === 'attend')
        return b.attendCount - a.attendCount || b.totalPoints - a.totalPoints || a.name.localeCompare(b.name, 'ko');
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [players, playerQuery, sortMode]);

  const selectedPlayer = useMemo(
    () => players.find((p) => p.name === selectedPlayerName) || players[0] || null,
    [players, selectedPlayerName]
  );

  const selectPlayer = (name: string) => {
    setSelectedPlayerName(name);
    setExpandedOppName(null);
    setMobileListOpen(false);
  };

  // 선택 선수 6각 능력치
  const radarValues = useMemo<[number, number, number, number, number, number]>(() => {
    if (!selectedPlayer) return [0, 0, 0, 0, 0, 0];
    const maxAttend = Math.max(...players.map((p) => p.attendCount), 1);
    const maxPlayed = Math.max(...players.map((p) => p.played), 1);
    const maxTitleScore = Math.max(
      ...players.map((p) => p.upperWins * 5 + p.upperRunners * 3 + p.lowerWins * 3),
      1
    );
    const myTitleScore =
      selectedPlayer.upperWins * 5 + selectedPlayer.upperRunners * 3 + selectedPlayer.lowerWins * 3;
    const maxPts = Math.max(...players.map((p) => p.totalPoints), 1);

    return [
      selectedPlayer.winRate,
      selectedPlayer.setWinRate,
      Math.round((selectedPlayer.attendCount / maxAttend) * 100),
      Math.round((selectedPlayer.played / maxPlayed) * 100),
      Math.round((myTitleScore / maxTitleScore) * 100),
      Math.round((selectedPlayer.totalPoints / maxPts) * 100),
    ];
  }, [selectedPlayer, players]);

  // 선택 선수의 상대별 전적 리스트
  const selectedOpponents = useMemo(() => {
    if (!selectedPlayer) return [];
    const q = oppFilter.trim().toLowerCase();
    return Array.from(selectedPlayer.opponents.values())
      .filter((o) => o.played > 0)
      .filter((o) => !q || o.oppName.toLowerCase().includes(q))
      .sort((a, b) => b.played - a.played || b.wins - a.wins || a.oppName.localeCompare(b.oppName, 'ko'));
  }, [selectedPlayer, oppFilter]);

  const top12Opponents = useMemo(() => selectedOpponents.slice(0, 12), [selectedOpponents]);

  const expandedOppRecord = useMemo(
    () => (expandedOppName && selectedPlayer ? selectedPlayer.opponents.get(expandedOppName) || null : null),
    [expandedOppName, selectedPlayer]
  );

  // 1:1 직접 비교
  const h2hSummary = useMemo(() => {
    if (!h2hA || !h2hB || h2hA === h2hB) return null;
    const matches = allH2H.filter(
      (m) => (m.p1 === h2hA && m.p2 === h2hB) || (m.p1 === h2hB && m.p2 === h2hA)
    );
    let aWins = 0;
    let bWins = 0;
    let aSets = 0;
    let bSets = 0;
    const rows = matches.map((m) => {
      const aIsP1 = m.p1 === h2hA;
      const sa = aIsP1 ? m.s1 : m.s2;
      const sb = aIsP1 ? m.s2 : m.s1;
      if (!m.isCoChampion) {
        aSets += sa;
        bSets += sb;
        if (sa > sb) aWins++;
        else if (sb > sa) bWins++;
      }
      return { date: m.date, roundLabel: m.roundLabel, sa, sb, isCoChampion: m.isCoChampion };
    });
    return { aWins, bWins, aSets, bSets, total: matches.length, rows };
  }, [allH2H, h2hA, h2hB]);

  const handleSettle = async () => {
    setSettling(true);
    await onSettleCurrentToDb();
    await refreshDb();
    setSettling(false);
  };

  return (
    <div className="space-y-4">
      {/* ================================================================= */}
      {/* 1. 상단 헤더 · DB 상태 · 동작 버튼 (index.html dx-head 계승) */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-extrabold text-indigo-600">{clubName}</p>
          <h2 className="text-lg md:text-xl font-black text-slate-900">📊 통계 대시보드</h2>
          <div className="mt-1 flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <span
              className={`w-2 h-2 rounded-full ${
                loadingDb
                  ? 'bg-amber-400 animate-pulse'
                  : dbData?.connected
                  ? 'bg-emerald-500'
                  : 'bg-slate-400'
              }`}
            />
            <span>
              {loadingDb
                ? 'Supabase DB에서 누적 통계를 불러오는 중...'
                : dbData?.connected
                ? `Supabase DB 연동 완료 · 역대 ${totalLeagues}회차 · ${totalMatches.toLocaleString()}경기`
                : '오늘 진행 중인 리그 기록 표시 중'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshDb()}
            disabled={loadingDb}
            className="h-9 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-black inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDb ? 'animate-spin' : ''}`} /> 통계 새로고침
          </button>
          {isOfficer && (
            <button
              type="button"
              onClick={() => void handleSettle()}
              disabled={settling}
              className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" />
              {settling ? 'DB 정산 중...' : '오늘 리그 DB 마감 정산'}
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. 전체 요약 3대 KPI (index.html dx-kpis 100% 동일!) */}
      {/* ================================================================= */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-sm">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500">총 대회 수</div>
          <div className="text-xl sm:text-3xl font-black text-slate-900 mt-1">
            {totalLeagues}
            <span className="text-xs sm:text-sm font-bold text-slate-400 ml-1">회</span>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-sm">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500">총 기록 경기 수</div>
          <div className="text-xl sm:text-3xl font-black text-blue-700 mt-1">
            {totalMatches.toLocaleString()}
            <span className="text-xs sm:text-sm font-bold text-slate-400 ml-1">경기</span>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-sm">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500">참가 선수 수</div>
          <div className="text-xl sm:text-3xl font-black text-emerald-700 mt-1">
            {players.length}
            <span className="text-xs sm:text-sm font-bold text-slate-400 ml-1">명</span>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. 종합 랭킹 4종 세로 막대 차트 (index.html dx-rank-grid 100% 동일!) */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <VerticalRankingChart
          title="최다 우승"
          sub="상위부·전체"
          items={rankUpperWins}
          unit="회"
          barColor="bg-blue-700"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
        <VerticalRankingChart
          title="최다 출석"
          items={rankAttend}
          unit="회"
          barColor="bg-teal-600"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
        <VerticalRankingChart
          title="하위부 최다 우승"
          items={rankLowerWins}
          unit="회"
          barColor="bg-indigo-600"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
        <VerticalRankingChart
          title="하위부 최다 준우승"
          items={rankLowerRunners}
          unit="회"
          barColor="bg-slate-600"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
      </div>

      {/* ================================================================= */}
      {/* 4. 선수별 기록 분석 (index.html 좌/우 2단 분할 100% 동일!) */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-slate-900">선수별 기록 분석</h3>
          <span className="text-[11px] font-bold text-slate-400">
            선수를 선택하면 상세 기록과 상대 전적이 표시됩니다
          </span>
        </div>

        <div className="p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-start">
          {/* 좌측: 선수 검색 · 정렬 4종 · 목록 (모바일 퀵칩 + 접기/펼치기 지원) */}
          <div className="space-y-2">
            {/* 모바일 퀵 칩 (상위 6명) */}
            <div className="flex lg:hidden gap-1.5 overflow-x-auto pb-1">
              {sortedPlayerList.slice(0, 6).map((tp, tidx) => {
                const isSel = tp.name === selectedPlayer?.name;
                return (
                  <button
                    key={`q-${tp.name}`}
                    type="button"
                    onClick={() => selectPlayer(tp.name)}
                    className={`px-2.5 py-1 rounded-full text-xs font-black border shrink-0 inline-flex items-center gap-1 ${
                      isSel
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    <span>{tidx + 1}</span>
                    <span>{tp.name}</span>
                    <span className="text-[10px] opacity-80">{tp.totalPoints}점</span>
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder="선수 이름 검색"
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs font-bold outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-4 bg-slate-100 border border-slate-200 rounded-xl p-0.5 gap-0.5">
              {(
                [
                  ['points', '점수순'],
                  ['winrate', '승률순'],
                  ['attend', '출석순'],
                  ['name', '이름순'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSortMode(k)}
                  className={`py-1.5 rounded-lg text-[11px] font-black transition ${
                    sortMode === k
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* 모바일 목록 토글 */}
            <button
              type="button"
              onClick={() => setMobileListOpen((v) => !v)}
              className="lg:hidden w-full py-1.5 rounded-lg bg-slate-100 border border-dashed border-slate-300 text-xs font-bold text-slate-600 inline-flex items-center justify-center gap-1"
            >
              {mobileListOpen ? (
                <>
                  선수 목록 접기 <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  전체 선수 목록 펼치기 ({sortedPlayerList.length}명) <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>

            <div className={`${mobileListOpen ? 'block' : 'hidden'} lg:block border border-slate-200 rounded-xl overflow-hidden`}>
              <div className="grid grid-cols-[28px_1fr_44px_38px_46px] gap-1 px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-500">
                <span>순위</span>
                <span>선수</span>
                <span className="text-right">점수</span>
                <span className="text-right">출석</span>
                <span className="text-right">승률</span>
              </div>
              <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100">
                {sortedPlayerList.map((p, idx) => {
                  const isSel = p.name === selectedPlayer?.name;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => selectPlayer(p.name)}
                      className={`w-full grid grid-cols-[28px_1fr_44px_38px_46px] gap-1 items-center px-2.5 py-2 text-left text-xs transition ${
                        isSel ? 'bg-blue-50 text-blue-900' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-black ${
                          idx < 3 ? 'text-blue-700' : 'text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex items-baseline gap-1 truncate">
                        <span className="font-black text-slate-900 truncate">{p.name}</span>
                        {p.grade && (
                          <span className="text-[10px] font-extrabold text-blue-600 shrink-0">
                            {p.grade}
                          </span>
                        )}
                      </span>
                      <span className="text-right font-black text-slate-800 text-[11px]">
                        {p.totalPoints}점
                      </span>
                      <span className="text-right font-bold text-slate-500 text-[11px]">
                        {p.attendCount}회
                      </span>
                      <span className="text-right">
                        <span
                          className={`inline-block px-1 py-0.2 rounded text-[10px] font-black ${
                            p.winRate >= 50
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-rose-50 text-rose-600'
                          }`}
                        >
                          {p.winRate.toFixed(0)}%
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 우측: 선택한 선수의 상세 패널 */}
          {selectedPlayer ? (
            <div className="space-y-4 min-w-0">
              {/* 1) 프로필 · 핵심 수치 */}
              <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 to-blue-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <h4 className="text-xl font-black text-slate-900">{selectedPlayer.name}</h4>
                    {selectedPlayer.grade && (
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-black">
                        {selectedPlayer.grade}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-extrabold text-slate-600">
                    종합 <span className="text-base font-black text-blue-700">{selectedPlayer.totalPoints}점</span>
                    <span className="mx-2 text-slate-300">|</span>
                    출석 <span className="font-black text-slate-900">{selectedPlayer.attendCount}회</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-white rounded-xl border border-slate-200 p-2.5">
                    <div className="text-[10px] font-bold text-slate-400">전체 전적 (승률)</div>
                    <div className="text-sm font-black text-slate-900 mt-0.5">
                      {selectedPlayer.wins}승 {selectedPlayer.losses}패{' '}
                      <span className="text-blue-700">({selectedPlayer.winRate.toFixed(1)}%)</span>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-2.5">
                    <div className="text-[10px] font-bold text-slate-400">세트 득실 (득실률)</div>
                    <div className="text-sm font-black text-slate-900 mt-0.5">
                      {selectedPlayer.setsWon - selectedPlayer.setsLost >= 0 ? '+' : ''}
                      {selectedPlayer.setsWon - selectedPlayer.setsLost}{' '}
                      <span className="text-slate-500 text-xs">({selectedPlayer.setWinRate.toFixed(1)}%)</span>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-2.5">
                    <div className="text-[10px] font-bold text-slate-400">상위부 입상</div>
                    <div className="text-xs font-black text-amber-700 mt-1">
                      🏆 {selectedPlayer.upperWins} · 🥈 {selectedPlayer.upperRunners} · 🥉 {selectedPlayer.upperSemis}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-2.5">
                    <div className="text-[10px] font-bold text-slate-400">하위부 입상</div>
                    <div className="text-xs font-black text-indigo-700 mt-1">
                      🏆 {selectedPlayer.lowerWins} · 🥈 {selectedPlayer.lowerRunners}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2) 차트 2종 (대회별 점수와 누적 추이 / 주요 상대별 전적) */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                {/* 좌: 대회별 점수와 누적 추이 + 6각 능력치 */}
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs font-black text-slate-900">대회별 점수와 누적 추이</h5>
                    <div className="inline-flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5">
                      {(
                        [
                          ['combo', '복합'],
                          ['line', '꺾은선'],
                          ['bar', '막대'],
                          ['radar', '6각 능력치'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setScoreChartType(k)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black transition ${
                            scoreChartType === k
                              ? 'bg-white text-blue-700 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-3">
                    {scoreChartType === 'radar' ? (
                      <HexRadarChart
                        values={radarValues}
                        labels={['경기승률', '세트득실', '출석률', '활동량', '입상력', '종합점수']}
                      />
                    ) : (
                      <ScoreTrendChart history={selectedPlayer.tourneyHistory} mode={scoreChartType} />
                    )}
                  </div>
                </div>

                {/* 우: 주요 상대별 전적 (상위 12명) */}
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs font-black text-slate-900">주요 상대별 전적</h5>
                    <div className="inline-flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5">
                      <button
                        type="button"
                        onClick={() => setOppChartType('stackedBar')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                          oppChartType === 'stackedBar'
                            ? 'bg-white text-blue-700 shadow-2xs'
                            : 'text-slate-500'
                        }`}
                      >
                        승·패
                      </button>
                      <button
                        type="button"
                        onClick={() => setOppChartType('winRateBar')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                          oppChartType === 'winRateBar'
                            ? 'bg-white text-blue-700 shadow-2xs'
                            : 'text-slate-500'
                        }`}
                      >
                        승률
                      </button>
                    </div>
                  </div>
                  <div className="p-3 space-y-1.5 max-h-64 overflow-y-auto">
                    {top12Opponents.length === 0 ? (
                      <div className="h-48 flex items-center justify-center text-xs font-bold text-slate-400">
                        맞대결 기록이 없습니다.
                      </div>
                    ) : (
                      top12Opponents.map((o) => {
                        const wr = o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0;
                        const maxPlayed = Math.max(...top12Opponents.map((x) => x.played), 1);
                        const winW = oppChartType === 'winRateBar' ? wr : Math.round((o.wins / maxPlayed) * 100);
                        const loseW = oppChartType === 'winRateBar' ? 100 - wr : Math.round((o.losses / maxPlayed) * 100);
                        return (
                          <button
                            key={o.oppName}
                            type="button"
                            onClick={() =>
                              setExpandedOppName((prev) => (prev === o.oppName ? null : o.oppName))
                            }
                            className="w-full flex items-center gap-2 text-left text-[11px] hover:bg-slate-50 rounded-md px-1 py-0.5 transition"
                          >
                            <span className="w-16 font-black text-slate-800 truncate shrink-0">
                              {o.oppName}
                            </span>
                            <div className="flex-1 h-3.5 bg-slate-100 rounded-full overflow-hidden flex">
                              {winW > 0 && (
                                <div className="bg-blue-600 h-full" style={{ width: `${winW}%` }} />
                              )}
                              {loseW > 0 && (
                                <div className="bg-rose-400 h-full" style={{ width: `${loseW}%` }} />
                              )}
                            </div>
                            <span className="w-20 text-right font-extrabold text-slate-600 shrink-0">
                              {oppChartType === 'winRateBar'
                                ? `${wr}% (${o.wins}-${o.losses})`
                                : `${o.wins}승 ${o.losses}패`}
                            </span>
                          </button>
                        );
                      })
                    )}
                    <p className="text-[10px] font-bold text-slate-400 pt-1">
                      맞대결 상위 12명 · 막대를 누르면 아래에 상세 경기 기록이 열립니다.
                    </p>
                  </div>
                </div>
              </div>

              {/* 3) 상대 선수별 상세 전적 (행 클릭 시 맞대결 기록 펼침!) */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="text-xs font-black text-slate-900">
                      상대 선수별 상세 전적{' '}
                      <span className="text-[11px] font-bold text-slate-400">
                        행을 클릭하면 날짜별 맞대결 스코어가 열립니다
                      </span>
                    </h5>
                  </div>
                  <input
                    type="search"
                    value={oppFilter}
                    onChange={(e) => setOppFilter(e.target.value)}
                    placeholder="상대 이름 필터"
                    className="h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-bold w-36 outline-none focus:border-blue-600"
                  />
                </div>

                {/* 선택한 상대와의 날짜별 맞대결 기록 패널 */}
                {expandedOppRecord && (
                  <div className="p-3 bg-blue-50/70 border-b border-blue-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-black text-blue-950">
                        ⚔️ {selectedPlayer.name} vs {expandedOppRecord.oppName} 맞대결 상세 (
                        {expandedOppRecord.wins}승 {expandedOppRecord.losses}패)
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedOppName(null)}
                        className="p-1 rounded-md hover:bg-blue-100 text-blue-800"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                      {[...expandedOppRecord.matches]
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((m, i) => (
                          <div
                            key={i}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-blue-100 flex items-center justify-between text-[11px]"
                          >
                            <span className="font-bold text-slate-500">
                              {m.date} · {m.stage}
                            </span>
                            <span
                              className={`font-black ${
                                m.isWin ? 'text-blue-700' : 'text-rose-600'
                              }`}
                            >
                              {m.myScore}:{m.opScore} ({m.isWin ? '승' : '패'})
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px]">
                      <tr>
                        <th className="py-2 px-3 text-left font-black">상대 선수</th>
                        <th className="py-2 px-2 text-center font-black">함께 참가</th>
                        <th className="py-2 px-2 text-center font-black">맞대결</th>
                        <th className="py-2 px-2 text-center font-black">전적</th>
                        <th className="py-2 px-2 text-center font-black">세트 득실</th>
                        <th className="py-2 px-3 text-right font-black">상대 승률</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedOpponents.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400 font-bold">
                            상대 전적 기록이 없습니다.
                          </td>
                        </tr>
                      ) : (
                        selectedOpponents.map((o) => {
                          const wr = o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0;
                          const diff = o.setsWon - o.setsLost;
                          const isOpen = expandedOppName === o.oppName;
                          return (
                            <tr
                              key={o.oppName}
                              onClick={() =>
                                setExpandedOppName((prev) => (prev === o.oppName ? null : o.oppName))
                              }
                              className={`cursor-pointer transition ${
                                isOpen ? 'bg-blue-50' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2 px-3 font-black text-slate-900">{o.oppName}</td>
                              <td className="py-2 px-2 text-center font-bold text-slate-500">
                                {o.coAttend}회
                              </td>
                              <td className="py-2 px-2 text-center font-bold text-slate-700">
                                {o.played}전
                              </td>
                              <td className="py-2 px-2 text-center font-black text-slate-800">
                                {o.wins}승 {o.losses}패
                              </td>
                              <td
                                className={`py-2 px-2 text-center font-black ${
                                  diff > 0
                                    ? 'text-blue-700'
                                    : diff < 0
                                    ? 'text-rose-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                {diff >= 0 ? `+${diff}` : diff}
                              </td>
                              <td className="py-2 px-3 text-right">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                                    wr >= 50
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-rose-50 text-rose-600'
                                  }`}
                                >
                                  {wr}%
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-16 text-center text-xs font-bold text-slate-400">
              표시할 선수 기록이 없습니다.
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 5. 하단 1:1 상대 전적 비교 (index.html h2h-box 100% 동일!) */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-1.5">
          <Swords className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm sm:text-base font-black text-slate-900">1:1 상대 전적 비교</h3>
        </div>
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
            <select
              value={h2hA}
              onChange={(e) => setH2hA(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-black text-slate-900"
            >
              <option value="">선수 1 선택</option>
              {players.map((p) => (
                <option key={`a-${p.name}`} value={p.name}>
                  {p.name} {p.grade ? `(${p.grade})` : ''}
                </option>
              ))}
            </select>
            <span className="text-center text-xs font-black text-slate-400 px-2">VS</span>
            <select
              value={h2hB}
              onChange={(e) => setH2hB(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-black text-slate-900"
            >
              <option value="">선수 2 선택</option>
              {players.map((p) => (
                <option key={`b-${p.name}`} value={p.name}>
                  {p.name} {p.grade ? `(${p.grade})` : ''}
                </option>
              ))}
            </select>
          </div>

          {h2hSummary ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center space-y-2">
                <div className="text-xs font-bold text-slate-500">
                  역대 맞대결 총 {h2hSummary.total}전 (세트 {h2hSummary.aSets} : {h2hSummary.bSets})
                </div>
                <div className="flex items-center justify-center gap-4 text-lg sm:text-2xl font-black">
                  <span className="text-blue-700">
                    {h2hA} {h2hSummary.aWins}승
                  </span>
                  <span className="text-slate-300">:</span>
                  <span className="text-rose-600">
                    {h2hSummary.bWins}승 {h2hB}
                  </span>
                </div>
                {h2hSummary.total > 0 && (
                  <div className="max-w-md mx-auto h-3 rounded-full bg-slate-200 overflow-hidden flex">
                    <div
                      className="bg-blue-600 h-full"
                      style={{
                        width: `${Math.round(
                          (h2hSummary.aWins / Math.max(h2hSummary.aWins + h2hSummary.bWins, 1)) * 100
                        )}%`,
                      }}
                    />
                    <div
                      className="bg-rose-500 h-full flex-1"
                    />
                  </div>
                )}
              </div>

              {h2hSummary.rows.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto">
                  {h2hSummary.rows.map((r, i) => (
                    <div
                      key={i}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white flex items-center justify-between text-xs"
                    >
                      <span className="font-bold text-slate-500">
                        {r.date} · {r.roundLabel}
                      </span>
                      <span className="font-black">
                        <span className={r.sa > r.sb ? 'text-blue-700' : 'text-slate-500'}>
                          {h2hA} {r.sa}
                        </span>
                        <span className="mx-1 text-slate-300">:</span>
                        <span className={r.sb > r.sa ? 'text-rose-600' : 'text-slate-500'}>
                          {r.sb} {h2hB}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-6 text-xs font-bold text-slate-400">
              서로 다른 두 선수를 선택하면 역대 맞대결 전적이 표시됩니다.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
