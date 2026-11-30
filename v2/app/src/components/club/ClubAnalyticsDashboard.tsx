// v2/app/src/components/club/ClubAnalyticsDashboard.tsx
// 기존 대덕밸리 index.html(#tab-dashboard-view) + dashboard.js 디자인·지표·차트를 그대로 계승한
// 멀티 동호회 공용 누적 통계 대시보드 (pingpong_v2 정규화 테이블 + 오늘 실시간 경기 자동 합산)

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
  oppGrade: string;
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
  groupPlayed: number;
  groupWins: number;
  bracketPlayed: number;
  bracketWins: number;
  setsWon: number;
  setsLost: number;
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
  const cx = 145;
  const cy = 118;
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
    <svg viewBox="0 0 290 236" className="w-full h-60 select-none">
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
        fill="rgba(30, 64, 175, 0.2)"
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

/** index.html 명예의 전당 4종 세로 막대 차트 (딥블루 #1e40af · Y축 눈금 · 45° X축 이름 · 클릭 시 선수 선택!) */
function VerticalRankingChart({
  title,
  sub,
  items,
  unit,
  selectedName,
  onSelectPlayer,
}: {
  title: string;
  sub?: string;
  items: { name: string; value: number }[];
  unit: string;
  selectedName: string;
  onSelectPlayer: (name: string) => void;
}) {
  const top10 = items.slice(0, 10);
  const rawMax = Math.max(...top10.map((i) => i.value), 1);
  // 깔끔한 정수 Y축 눈금 계산
  const step = rawMax <= 5 ? 1 : rawMax <= 10 ? 1 : rawMax <= 25 ? 5 : 10;
  const maxY = Math.ceil(rawMax / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= maxY; v += step) ticks.push(v);

  const W = 280;
  const H = 195;
  const padL = 26;
  const padR = 8;
  const padT = 12;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = top10.length > 0 ? plotW / top10.length : plotW;
  const barW = Math.min(18, Math.max(10, slotW * 0.64));

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col">
      <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-baseline gap-1.5">
        <h3 className="text-xs sm:text-[13px] font-black text-slate-900">{title}</h3>
        {sub && <span className="text-[10.5px] font-bold text-slate-400">{sub}</span>}
      </div>

      {top10.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs font-bold text-slate-400">
          아직 기록이 없습니다.
        </div>
      ) : (
        <div className="px-2 py-2">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44 sm:h-48 select-none">
            {/* Y축 가이드선 + 눈금 */}
            {ticks.map((v) => {
              const y = padT + plotH - (v / maxY) * plotH;
              return (
                <g key={v}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#eef2f6" strokeWidth={0.9} />
                  <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="9.5" fill="#64748b">
                    {v}
                  </text>
                </g>
              );
            })}

            {/* 세로 막대 + 45° 이름 라벨 */}
            {top10.map((it, idx) => {
              const cx = padL + slotW * idx + slotW / 2;
              const bh = Math.max(2, (it.value / maxY) * plotH);
              const y = padT + plotH - bh;
              const isSel = it.name === selectedName;
              return (
                <g
                  key={`${it.name}-${idx}`}
                  onClick={() => onSelectPlayer(it.name)}
                  className="cursor-pointer group"
                >
                  <rect
                    x={cx - barW / 2}
                    y={y}
                    width={barW}
                    height={bh}
                    rx={3}
                    fill={isSel ? '#2563eb' : '#1e40af'}
                    opacity={isSel ? 1 : 0.92}
                  >
                    <title>{`${it.name}: ${it.value}${unit}`}</title>
                  </rect>
                  <text
                    x={cx}
                    y={padT + plotH + 10}
                    textAnchor="end"
                    fontSize="9.5"
                    fontWeight={isSel ? '800' : '600'}
                    fill={isSel ? '#1e40af' : '#475569'}
                    transform={`rotate(-45 ${cx} ${padT + plotH + 10})`}
                  >
                    {it.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

/** 대회별 점수 & 누적 추이 차트 (index.html 복합/꺾은선/막대 그대로!) */
function ScoreTrendChart({
  history,
  mode,
}: {
  history: TourneyHistoryItem[];
  mode: 'combo' | 'line' | 'bar';
}) {
  if (history.length === 0) {
    return (
      <div className="h-60 flex items-center justify-center text-xs font-bold text-slate-400">
        대회 참가 이력이 없습니다.
      </div>
    );
  }

  const W = 440;
  const H = 240;
  const padL = 38;
  const padR = 42;
  const padT = 26;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxDay = Math.max(...history.map((h) => h.points), 9);
  const maxCumRaw = Math.max(...history.map((h) => h.cumulativePoints), 20);
  const maxCum = Math.ceil(maxCumRaw / 20) * 20;
  const stepX = plotW / Math.max(history.length, 1);
  const barW = Math.min(14, Math.max(4, stepX * 0.62));

  const xOf = (i: number) => padL + stepX * i + stepX / 2;
  const yDay = (v: number) => padT + plotH - (v / maxDay) * plotH;
  const yCum = (v: number) => padT + plotH - (v / maxCum) * plotH;

  const cumLinePoints = history.map((h, i) => `${xOf(i)},${yCum(h.cumulativePoints)}`).join(' ');
  const dayLinePoints = history.map((h, i) => `${xOf(i)},${yDay(h.points)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-60 select-none">
      {/* 상단 범례 */}
      <g transform={`translate(${W / 2 - 96}, 10)`}>
        {mode !== 'bar' && (
          <>
            <circle cx={6} cy={0} r={3.5} fill="none" stroke="#1e40af" strokeWidth={1.8} />
            <text x={14} y={3.5} fontSize="10" fontWeight="700" fill="#475569">
              누적 승점
            </text>
          </>
        )}
        {mode !== 'line' && (
          <>
            <circle cx={88} cy={0} r={3.5} fill="#93b4ea" />
            <text x={96} y={3.5} fontSize="10" fontWeight="700" fill="#475569">
              대회별 획득 점수
            </text>
          </>
        )}
      </g>

      {/* Y축 가이드선 + 좌/우 눈금 */}
      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const y = padT + plotH * (1 - r);
        return (
          <g key={r}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#eef2f6" strokeWidth={0.9} />
            <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b">
              {Math.round(maxDay * r)}
            </text>
            {mode !== 'bar' && (
              <text x={W - padR + 5} y={y + 3} textAnchor="start" fontSize="9" fill="#64748b">
                {Math.round(maxCum * r)}
              </text>
            )}
          </g>
        );
      })}

      {/* 좌·우 축 세로 라벨 */}
      <text
        x={10}
        y={padT + plotH / 2}
        textAnchor="middle"
        fontSize="9"
        fontWeight="700"
        fill="#64748b"
        transform={`rotate(-90 10 ${padT + plotH / 2})`}
      >
        대회 획득 점수
      </text>
      {mode !== 'bar' && (
        <text
          x={W - 9}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill="#64748b"
          transform={`rotate(90 ${W - 9} ${padT + plotH / 2})`}
        >
          누적 승점
        </text>
      )}

      {/* 대회별 획득 점수 막대 */}
      {(mode === 'combo' || mode === 'bar') &&
        history.map((h, i) => {
          const x = xOf(i) - barW / 2;
          const y = yDay(h.points);
          const bh = padT + plotH - y;
          return (
            <rect
              key={`b-${h.slug}-${i}`}
              x={x}
              y={y}
              width={barW}
              height={Math.max(2, bh)}
              rx={2}
              fill="#93b4ea"
            >
              <title>{`${h.date} · +${h.points}점 (${h.detail}) · 누적 ${h.cumulativePoints}점`}</title>
            </rect>
          );
        })}

      {/* 누적 승점 꺾은선 */}
      {(mode === 'combo' || mode === 'line') && (
        <>
          <polyline
            fill="none"
            stroke="#1e40af"
            strokeWidth={2}
            strokeLinejoin="round"
            points={cumLinePoints}
          />
          {history.map((h, i) => (
            <circle
              key={`c-${h.slug}-${i}`}
              cx={xOf(i)}
              cy={yCum(h.cumulativePoints)}
              r={2.8}
              fill="#1e40af"
              stroke="#fff"
              strokeWidth={1}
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
          strokeWidth={1.5}
          strokeDasharray="3 2"
          points={dayLinePoints}
        />
      )}

      {/* X축 날짜 라벨 (45° 기울임) */}
      {history.map((h, i) => {
        const showEvery = Math.max(1, Math.ceil(history.length / 10));
        if (i % showEvery !== 0 && i !== history.length - 1) return null;
        const x = xOf(i);
        const y = padT + plotH + 12;
        return (
          <text
            key={`x-${h.slug}-${i}`}
            x={x}
            y={y}
            textAnchor="end"
            fontSize="8.5"
            fontWeight="600"
            fill="#64748b"
            transform={`rotate(-45 ${x} ${y})`}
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
    const leagueMeta = new Map<string, string>();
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
          groupPlayed: 0,
          groupWins: 0,
          bracketPlayed: 0,
          bracketWins: 0,
          setsWon: 0,
          setsLost: 0,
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
          oppGrade: gradeByName.get(oppName) || pMap.get(oppName)?.grade || '',
          coAttend: 0,
          played: 0,
          wins: 0,
          losses: 0,
          setsWon: 0,
          setsLost: 0,
          matches: [],
        };
        p.opponents.set(oppName, o);
      } else if (!o.oppGrade) {
        o.oppGrade = gradeByName.get(oppName) || pMap.get(oppName)?.grade || '';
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
      dbData.playerRows.forEach((r) => {
        dbSlugs.add(r.board_slug);
        ensureP(r.player_name, r.grade);
        addAttendee(r.board_slug, r.match_date, r.player_name);
      });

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

      if (m.kind === 'group') {
        p1.groupPlayed++;
        p2.groupPlayed++;
        if (p1Won) p1.groupWins++;
        else if (p2Won) p2.groupWins++;
      } else {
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

    const sortedSlugs = Array.from(leagueMeta.entries()).sort(
      (a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])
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

    list.sort(
      (a, b) => b.totalPoints - a.totalPoints || b.winRate - a.winRate || a.name.localeCompare(b.name, 'ko')
    );

    return {
      players: list,
      totalLeagues: sortedSlugs.length,
      totalMatches: combinedH2H.length,
      allH2H: combinedH2H.sort((a, b) => b.date.localeCompare(a.date)),
    };
  }, [dbData, todayAnalytics, currentBoardSlug, dataset.matchDate, members]);

  useEffect(() => {
    if (players.length > 0 && (!selectedPlayerName || !players.some((p) => p.name === selectedPlayerName))) {
      setSelectedPlayerName(players[0].name);
    }
    if (players.length >= 2 && !h2hA && !h2hB) {
      setH2hA(players[0].name);
      setH2hB(players[1].name);
    }
  }, [players, selectedPlayerName, h2hA, h2hB]);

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

  // 선택 선수 라이벌 요약 4종 (최다 대결 · 최다 동반 대회 · 강세 상대 · 열세 상대)
  const rivalSummary = useMemo(() => {
    if (!selectedPlayer) return null;
    const allOpps = Array.from(selectedPlayer.opponents.values());
    const playedOpps = allOpps.filter((o) => o.played > 0);
    const mostPlayed = [...playedOpps].sort((a, b) => b.played - a.played || b.wins - a.wins)[0] || null;
    const mostCoAttend = [...allOpps].sort((a, b) => b.coAttend - a.coAttend)[0] || null;
    const eligible = playedOpps.filter((o) => o.played >= 2);
    const strongest =
      [...eligible].sort(
        (a, b) => b.wins / b.played - a.wins / a.played || b.played - a.played
      )[0] || null;
    const weakest =
      [...eligible].sort(
        (a, b) => a.wins / a.played - b.wins / b.played || b.played - a.played
      )[0] || null;
    return { mostPlayed, mostCoAttend, strongest, weakest };
  }, [selectedPlayer]);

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

  const maxOppPlayed = Math.max(...top12Opponents.map((x) => x.played), 5);
  const oppAxisMax = Math.ceil(maxOppPlayed / 5) * 5;

  return (
    <div className="space-y-4">
      {/* ================================================================= */}
      {/* 1. 상단 헤더 (index.html dx-head 100% 동일) */}
      {/* ================================================================= */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <p className="text-xs font-bold text-slate-400">{clubName}</p>
          <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            통계 대시보드
          </h2>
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
                ? '통계를 불러오는 중입니다…'
                : dbData?.connected
                ? `최신 통계입니다 · 정규 ${totalLeagues}개 대회 · ${totalMatches.toLocaleString()}경기`
                : '오늘 진행 중인 리그 기록 표시 중'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshDb()}
            disabled={loadingDb}
            className="h-9 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDb ? 'animate-spin' : ''}`} /> 통계 새로고침
          </button>
          {isOfficer && (
            <button
              type="button"
              onClick={() => void handleSettle()}
              disabled={settling}
              className="h-9 px-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" />
              {settling ? 'DB 정산 중...' : '오늘 리그 DB 정산'}
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. 전체 요약 3대 KPI (숫자 위 · 라벨 아래 — index.html 동일!) */}
      {/* ================================================================= */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3.5 sm:px-5 sm:py-4 shadow-2xs">
          <div className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {totalLeagues}
            <span className="text-xs sm:text-sm font-bold text-slate-500 ml-0.5">회</span>
          </div>
          <div className="text-[11px] sm:text-xs font-semibold text-slate-400 mt-1">총 대회 수</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3.5 sm:px-5 sm:py-4 shadow-2xs">
          <div className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {totalMatches.toLocaleString()}
            <span className="text-xs sm:text-sm font-bold text-slate-500 ml-0.5">경기</span>
          </div>
          <div className="text-[11px] sm:text-xs font-semibold text-slate-400 mt-1">총 기록 경기 수</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3.5 sm:px-5 sm:py-4 shadow-2xs">
          <div className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {players.length}
            <span className="text-xs sm:text-sm font-bold text-slate-500 ml-0.5">명</span>
          </div>
          <div className="text-[11px] sm:text-xs font-semibold text-slate-400 mt-1">참가 선수 수</div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. 종합 랭킹 4종 (PC/아이패드 가로 4열 1줄 · 딥블루 막대 — index.html 동일!) */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <VerticalRankingChart
          title="최다 우승"
          sub="상위부·전체"
          items={rankUpperWins}
          unit="회"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
        <VerticalRankingChart
          title="최다 출석"
          items={rankAttend}
          unit="회"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
        <VerticalRankingChart
          title="하위부 최다 우승"
          items={rankLowerWins}
          unit="회"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
        <VerticalRankingChart
          title="하위부 최다 준우승"
          items={rankLowerRunners}
          unit="회"
          selectedName={selectedPlayer?.name || ''}
          onSelectPlayer={selectPlayer}
        />
      </div>

      {/* ================================================================= */}
      {/* 4. 선수별 기록 분석 (index.html 좌/우 2단 분할 100% 동일!) */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-slate-900">선수별 기록 분석</h3>
          <span className="text-[11px] font-semibold text-slate-400">
            선수를 선택하면 상세 기록이 표시됩니다
          </span>
        </div>

        <div className="p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-4 items-start">
          {/* 좌측: 선수 검색 · 정렬 4종 · 목록 */}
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
                        ? 'bg-blue-700 text-white border-blue-700'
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
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 text-xs font-semibold outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-4 bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5">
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
                  className={`py-1.5 rounded-md text-[11px] font-extrabold transition ${
                    sortMode === k
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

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

            <div
              className={`${
                mobileListOpen ? 'block' : 'hidden'
              } lg:block border border-slate-200 rounded-xl overflow-hidden`}
            >
              <div className="grid grid-cols-[24px_1fr_42px_34px_46px] gap-1 px-2.5 py-2 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-400">
                <span>순위</span>
                <span>선수</span>
                <span className="text-right">점수</span>
                <span className="text-right">출석</span>
                <span className="text-right">승률</span>
              </div>
              <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-100">
                {sortedPlayerList.map((p, idx) => {
                  const isSel = p.name === selectedPlayer?.name;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => selectPlayer(p.name)}
                      className={`w-full grid grid-cols-[24px_1fr_42px_34px_46px] gap-1 items-center px-2.5 py-2 text-left text-xs transition border-l-[3px] ${
                        isSel
                          ? 'bg-blue-50/80 border-l-blue-700'
                          : 'bg-white border-l-transparent hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-black ${
                          idx < 3 ? 'text-blue-700' : 'text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex items-center gap-1 truncate">
                        <span className="font-black text-slate-900 truncate">{p.name}</span>
                        {p.grade && (
                          <span className="text-[9.5px] font-bold px-1 py-0.2 rounded bg-slate-100 text-slate-500 shrink-0">
                            {p.grade}
                          </span>
                        )}
                      </span>
                      <span className="text-right font-black text-slate-800 text-[11px]">
                        {p.totalPoints}점
                      </span>
                      <span className="text-right font-semibold text-slate-400 text-[11px]">
                        {p.attendCount}회
                      </span>
                      <span className="text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-black ${
                            p.winRate >= 50
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {p.winRate.toFixed(1)}%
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
              {/* 1) 프로필 · 3열 핵심 수치 · 하단 라이벌 요약 (스크린샷 100% 동일!) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xl font-black text-slate-900">{selectedPlayer.name}</h4>
                      {selectedPlayer.grade && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-xs font-extrabold">
                          {selectedPlayer.grade}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-500 mt-1">
                      정규 금요리그 출석{' '}
                      <strong className="text-slate-900">{selectedPlayer.attendCount}회</strong> /{' '}
                      {totalLeagues}회 (출석률{' '}
                      <strong className="text-slate-900">
                        {totalLeagues > 0
                          ? ((selectedPlayer.attendCount / totalLeagues) * 100).toFixed(1)
                          : '0.0'}
                        %
                      </strong>
                      )
                    </p>
                  </div>

                  {/* 우측 입상 알약 배지 */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                    {selectedPlayer.upperWins > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-100">
                        상위/전체 우승 <strong>{selectedPlayer.upperWins}회</strong>
                      </span>
                    )}
                    {selectedPlayer.upperRunners > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        상위 준우승 <strong>{selectedPlayer.upperRunners}회</strong>
                      </span>
                    )}
                    {selectedPlayer.upperSemis > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        상위 4강 <strong>{selectedPlayer.upperSemis}회</strong>
                      </span>
                    )}
                    {selectedPlayer.lowerWins > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-100">
                        하위 우승 <strong>{selectedPlayer.lowerWins}회</strong>
                      </span>
                    )}
                    {selectedPlayer.lowerRunners > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                        하위 준우승 <strong>{selectedPlayer.lowerRunners}회</strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* 3열 핵심 수치 (세로 구분선) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                  <div className="pb-3 sm:pb-0 sm:pr-4">
                    <div className="text-[11px] font-bold text-slate-400">통산 누적 승점</div>
                    <div className="text-2xl sm:text-[26px] font-black text-slate-900 mt-1">
                      {selectedPlayer.totalPoints}
                      <span className="text-sm font-extrabold ml-0.5">점</span>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-1">
                      출석 대회당 평균{' '}
                      <strong className="text-slate-700">
                        {selectedPlayer.attendCount > 0
                          ? (selectedPlayer.totalPoints / selectedPlayer.attendCount).toFixed(1)
                          : '0.0'}
                        점
                      </strong>
                    </div>
                  </div>

                  <div className="py-3 sm:py-0 sm:px-4">
                    <div className="text-[11px] font-bold text-slate-400">통산 매치 승률</div>
                    <div className="text-2xl sm:text-[26px] font-black text-slate-900 mt-1">
                      {selectedPlayer.winRate.toFixed(1)}%
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-1">
                      총 {selectedPlayer.played}경기 중{' '}
                      <strong className="text-slate-800">
                        {selectedPlayer.wins}승 {selectedPlayer.losses}패
                      </strong>
                    </div>
                    <div className="text-[10.5px] font-semibold text-slate-400 mt-0.5">
                      예선 {selectedPlayer.groupWins}승 · 본선 {selectedPlayer.bracketWins}승
                    </div>
                  </div>

                  <div className="pt-3 sm:pt-0 sm:pl-4">
                    <div className="text-[11px] font-bold text-slate-400">통산 세트 득실</div>
                    <div
                      className={`text-2xl sm:text-[26px] font-black mt-1 ${
                        selectedPlayer.setsWon - selectedPlayer.setsLost >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }`}
                    >
                      {selectedPlayer.setsWon - selectedPlayer.setsLost >= 0 ? '+' : ''}
                      {selectedPlayer.setsWon - selectedPlayer.setsLost}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-1">
                      {selectedPlayer.setsWon}득 / {selectedPlayer.setsLost}실 (득실률{' '}
                      <strong className="text-slate-700">
                        {selectedPlayer.setWinRate.toFixed(1)}%
                      </strong>
                      )
                    </div>
                  </div>
                </div>

                {/* 하단 라이벌 요약 박스 (index.html 동일!) */}
                {rivalSummary && (
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div>
                      <div className="text-[10.5px] font-bold text-slate-400">최다 대결 상대</div>
                      <div className="font-black text-slate-900 mt-0.5">
                        {rivalSummary.mostPlayed
                          ? `${rivalSummary.mostPlayed.oppName} (${rivalSummary.mostPlayed.played}전 ${rivalSummary.mostPlayed.wins}승 ${rivalSummary.mostPlayed.losses}패)`
                          : '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold text-slate-400">최다 동반 대회</div>
                      <div className="font-black text-slate-900 mt-0.5">
                        {rivalSummary.mostCoAttend
                          ? `${rivalSummary.mostCoAttend.oppName} (${rivalSummary.mostCoAttend.coAttend}회)`
                          : '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold text-slate-400">
                        강세 상대 (2전 이상 중 승률 최고)
                      </div>
                      <div className="font-black text-blue-700 mt-0.5">
                        {rivalSummary.strongest
                          ? `${rivalSummary.strongest.oppName} (${Math.round(
                              (rivalSummary.strongest.wins / rivalSummary.strongest.played) * 100
                            )}%)`
                          : '-'}
                      </div>
                    </div>
                    <div className="sm:col-span-3 pt-1.5 border-t border-slate-200/70">
                      <div className="text-[10.5px] font-bold text-slate-400">
                        열세 상대 (2전 이상 중 승률 최저)
                      </div>
                      <div className="font-black text-rose-600 mt-0.5">
                        {rivalSummary.weakest
                          ? `${rivalSummary.weakest.oppName} (${Math.round(
                              (rivalSummary.weakest.wins / rivalSummary.weakest.played) * 100
                            )}%)`
                          : '-'}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 2) 차트 2종 나란히 */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                {/* 좌: 대회별 점수와 누적 추이 + 6각 능력치 */}
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs sm:text-[13px] font-black text-slate-900">
                      대회별 점수와 누적 추이
                    </h5>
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
                  <div className="p-2.5">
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

                {/* 우: 주요 상대별 전적 (파랑 승리 + 빨강 패배 스택 바 + 눈금 축) */}
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs sm:text-[13px] font-black text-slate-900">
                      주요 상대별 전적
                    </h5>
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

                  <div className="p-3">
                    {/* 범례 */}
                    <div className="flex items-center justify-center gap-4 text-[10.5px] font-bold text-slate-500 mb-2.5">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-700 inline-block" /> 승리 (승)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> 패배 (패)
                      </span>
                    </div>

                    {top12Opponents.length === 0 ? (
                      <div className="h-48 flex items-center justify-center text-xs font-bold text-slate-400">
                        맞대결 기록이 없습니다.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {top12Opponents.map((o) => {
                          const wr = o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0;
                          const winPct =
                            oppChartType === 'winRateBar'
                              ? wr
                              : Math.round((o.wins / oppAxisMax) * 100);
                          const losePct =
                            oppChartType === 'winRateBar'
                              ? 100 - wr
                              : Math.round((o.losses / oppAxisMax) * 100);
                          return (
                            <button
                              key={o.oppName}
                              type="button"
                              onClick={() =>
                                setExpandedOppName((prev) => (prev === o.oppName ? null : o.oppName))
                              }
                              className="w-full flex items-center gap-2 text-left text-[11px] hover:bg-slate-50 rounded px-1 py-0.5 transition"
                              title={`${o.oppName}: ${o.wins}승 ${o.losses}패 (${wr}%) — 클릭 시 맞대결 기록 보기`}
                            >
                              <span className="w-12 text-right font-bold text-slate-700 truncate shrink-0">
                                {o.oppName}
                              </span>
                              <div className="flex-1 h-3.5 bg-slate-50 rounded-sm overflow-hidden flex border border-slate-100">
                                {winPct > 0 && (
                                  <div
                                    className="bg-blue-700 h-full transition-all"
                                    style={{ width: `${winPct}%` }}
                                  />
                                )}
                                {losePct > 0 && (
                                  <div
                                    className="bg-red-600 h-full transition-all"
                                    style={{ width: `${losePct}%` }}
                                  />
                                )}
                              </div>
                            </button>
                          );
                        })}

                        {/* 하단 X축 눈금 */}
                        <div className="flex items-center gap-2 pt-1 text-[9.5px] font-bold text-slate-400">
                          <span className="w-12 shrink-0" />
                          <div className="flex-1 flex justify-between border-t border-slate-200 pt-1">
                            {oppChartType === 'winRateBar' ? (
                              <>
                                <span>0%</span>
                                <span>50%</span>
                                <span>100%</span>
                              </>
                            ) : (
                              <>
                                <span>0</span>
                                <span>{Math.round(oppAxisMax / 3)}</span>
                                <span>{Math.round((oppAxisMax * 2) / 3)}</span>
                                <span>{oppAxisMax}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <p className="text-[10px] font-semibold text-slate-400 text-center pt-0.5">
                          맞대결이 많은 상위 12명 기준 · 막대를 누르면 맞대결 기록이 표시됩니다.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 3) 상대 선수별 상세 전적 (부수 배지 · 파랑승-빨강패 · 득실(득/실) · 미니 프로그레스 바!) */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h5 className="text-xs sm:text-[13px] font-black text-slate-900">
                    상대 선수별 상세 전적{' '}
                    <span className="text-[11px] font-semibold text-slate-400">
                      행을 선택하면 맞대결 기록이 열립니다
                    </span>
                  </h5>
                  <input
                    type="search"
                    value={oppFilter}
                    onChange={(e) => setOppFilter(e.target.value)}
                    placeholder="상대 이름 필터"
                    className="h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold w-36 outline-none focus:border-blue-600"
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
                                m.isWin ? 'text-blue-700' : 'text-red-600'
                              }`}
                            >
                              {m.myScore}:{m.opScore} ({m.isWin ? '승' : '패'})
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-400 text-[11px]">
                      <tr>
                        <th className="py-2.5 px-3.5 text-left font-bold">상대 선수</th>
                        <th className="py-2.5 px-2 text-center font-bold">함께 참가한 대회</th>
                        <th className="py-2.5 px-2 text-center font-bold">맞대결</th>
                        <th className="py-2.5 px-2 text-center font-bold">전적</th>
                        <th className="py-2.5 px-2 text-center font-bold">세트 득실</th>
                        <th className="py-2.5 px-3.5 text-right font-bold">상대 승률</th>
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
                                isOpen ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2.5 px-3.5 whitespace-nowrap">
                                <span className="font-black text-slate-900">{o.oppName}</span>
                                {o.oppGrade && (
                                  <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                                    {o.oppGrade}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-center font-bold text-slate-700 whitespace-nowrap">
                                {o.coAttend}회
                              </td>
                              <td className="py-2.5 px-2 text-center font-bold text-slate-700 whitespace-nowrap">
                                {o.played}전
                              </td>
                              <td className="py-2.5 px-2 text-center font-black whitespace-nowrap">
                                <span className="text-blue-700">{o.wins}승</span>
                                <span className="mx-1 text-slate-300">-</span>
                                <span className="text-red-600">{o.losses}패</span>
                              </td>
                              <td className="py-2.5 px-2 text-center whitespace-nowrap">
                                <span
                                  className={`font-black ${
                                    diff > 0
                                      ? 'text-emerald-700'
                                      : diff < 0
                                      ? 'text-red-600'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {diff >= 0 ? `+${diff}` : diff}
                                </span>
                                <span className="text-[11px] font-semibold text-slate-400 ml-1">
                                  ({o.setsWon}/{o.setsLost})
                                </span>
                              </td>
                              <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2 justify-end">
                                  <div className="w-12 h-1.5 rounded-full bg-slate-200 overflow-hidden hidden sm:block">
                                    <div
                                      className={`h-full rounded-full ${
                                        wr >= 50 ? 'bg-blue-700' : 'bg-slate-400'
                                      }`}
                                      style={{ width: `${wr}%` }}
                                    />
                                  </div>
                                  <span className="font-black text-slate-800 w-8 text-right">
                                    {wr}%
                                  </span>
                                </div>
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
      {/* 5. 하단 1:1 상대 전적 비교 (index.html 동일) */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-1.5">
          <Swords className="w-4 h-4 text-blue-700" />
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
                  <span className="text-red-600">
                    {h2hSummary.bWins}승 {h2hB}
                  </span>
                </div>
                {h2hSummary.total > 0 && (
                  <div className="max-w-md mx-auto h-3 rounded-full bg-slate-200 overflow-hidden flex">
                    <div
                      className="bg-blue-700 h-full"
                      style={{
                        width: `${Math.round(
                          (h2hSummary.aWins / Math.max(h2hSummary.aWins + h2hSummary.bWins, 1)) * 100
                        )}%`,
                      }}
                    />
                    <div className="bg-red-600 h-full flex-1" />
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
                        <span className={r.sb > r.sa ? 'text-red-600' : 'text-slate-500'}>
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
