import { useEffect, useMemo, useRef, useState } from 'react';
import { Trophy, ZoomIn, ZoomOut, Dices, Search, X, Maximize2, Minimize2 } from 'lucide-react';
import {
  computePodiumAndPlacements,
  type BracketMatch,
  type BracketRound,
  type BracketSlot,
  type RawEntry,
} from '../../core/tournamentEngine';
import { usePinchZoom } from '../../components/tournament/usePinchZoom';

interface PlayerMatchRecord {
  roundIndex: number;
  matchIdx: number;
  roundName: string;
  match: BracketMatch;
  opponentLabel: string;
  result: 'win' | 'loss' | 'bye' | 'pending';
  scoreText: string;
}

interface BracketPlayerSummary {
  entry: RawEntry;
  matches: PlayerMatchRecord[];
  highestRound: string;
}

interface BracketTreeViewProps {
  rounds: BracketRound[];
  champion?: BracketSlot | null;
  eventType: 'singles' | 'team';
  onSelectMatch: (m: BracketMatch) => void;
  onSimulateBracket?: () => void;
  /** 동호회 상·하위부 좌우 나란히 대칭용: 'ltr'(좌→우) 또는 'rtl'(우→좌 미러링) 강제 */
  forcedDirection?: 'ltr' | 'rtl';
  /** 컴팩트 헤더 제목 (상위 토너먼트 / 하위 토너먼트 나란히 배치 시 간결한 툴바 + CHAMPION 박스 사용) */
  compactTitle?: string;
  /** 선수 박스 2번째 줄 표시 내용: 'club'(오픈대회 기본 · 동호회명) | 'groupRank'(동호회 리그 · 1조 1위 등 예선 순위) */
  sublineMode?: 'club' | 'groupRank';
}

const SLOT_PITCH = 40; // 1라운드 개별 선수 박스 세로 간격 (1박스 = 1명)
const CONN_W = 24; // 정통 ┐/┘ 포크 연결선 폭
const BADGE_COL_W = 44; // 좌/우 외곽 입상 배지 여백
const CENTER_GAP = 64; // 좌우 대칭 모드 중앙 결승 연결 구간 폭
const CHAMP_W = 240; // 우승·준우승·공동 3등 입상 박스 폭
const CHAMP_H = 128;

export function BracketTreeView({
  rounds,
  champion,
  eventType,
  onSelectMatch,
  onSimulateBracket,
  forcedDirection,
  compactTitle,
  sublineMode = 'club',
}: BracketTreeViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const r1Count = rounds[0]?.matches.length || 0;

  const computeDefaultLayout = (): 'split' | 'single' => {
    if (forcedDirection) return 'single';
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    return isDesktop && rounds.length >= 2 && r1Count <= 32 ? 'split' : 'single';
  };
  const [layoutMode, setLayoutMode] = useState<'split' | 'single'>(computeDefaultLayout);
  const [cardStyle, setCardStyle] = useState<'ultraslim' | 'uniform'>('ultraslim');
  const isRtl = forcedDirection === 'rtl';
  const isSplit = !forcedDirection && layoutMode === 'split' && rounds.length >= 2 && r1Count >= 2;
  const isCompactMode = Boolean(compactTitle);

  const computeFitZoom = (canvasW: number) => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const containerW = scrollRef.current?.clientWidth
      ? scrollRef.current.clientWidth - (isMobile ? 20 : 42)
      : Math.min(typeof window !== 'undefined' ? window.innerWidth - (isMobile ? 36 : 72) : 1200, 1206);
    if (isMobile) {
      if (isCompactMode && canvasW > 0) {
        return Math.min(0.92, Math.max(0.45, Math.floor((containerW / canvasW) * 100) / 100));
      }
      return r1Count >= 64 ? 0.65 : 0.78;
    }
    if (r1Count <= 32 && canvasW > 0) {
      return Math.min(1, Math.max(0.45, Math.floor((containerW / canvasW) * 100) / 100));
    }
    return isSplit ? 0.62 : 0.85;
  };

  const [zoom, setZoom] = useState<number>(0.88);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hoveredEntryId, setHoveredEntryId] = useState<string | null>(null);
  const [pinnedEntryId, setPinnedEntryId] = useState<string | null>(null);
  const [treeSearch, setTreeSearch] = useState<string>('');

  const activeTrackId = hoveredEntryId || pinnedEntryId;

  useEffect(() => {
    const nextLayout = computeDefaultLayout();
    setLayoutMode(nextLayout);
    setPinnedEntryId(null);
    setTreeSearch('');
  }, [r1Count, rounds[0]?.matches[0]?.slot1?.entry?.id]);

  // 두 손가락 핀치 줌 (35% ~ 150%)
  usePinchZoom({
    scrollRef,
    zoom,
    setZoom,
    minZoom: 0.35,
    maxZoom: 1.5,
    deps: [isFullscreen],
  });

  // 본선 트리 전체 선수 및 라운드별 경기 이력 인덱싱
  const playerMap = useMemo(() => {
    const map = new Map<string, BracketPlayerSummary>();
    rounds.forEach((r, rIdx) => {
      r.matches.forEach((m, mIdx) => {
        const pairs: [BracketSlot, BracketSlot, boolean][] = [
          [m.slot1, m.slot2, true],
          [m.slot2, m.slot1, false],
        ];
        pairs.forEach(([me, opp, isSlot1]) => {
          if (!me.entry) return;
          const id = me.entry.id;
          if (!map.has(id)) {
            map.set(id, { entry: me.entry, matches: [], highestRound: r.roundName });
          }
          const summary = map.get(id)!;
          summary.highestRound = r.roundName;

          let result: PlayerMatchRecord['result'] = 'pending';
          let scoreText = '';
          if (opp.isBye) {
            result = 'bye';
            scoreText = '부전승';
          } else if (m.isCoChampion) {
            result = 'win';
            scoreText = '공동우승';
          } else if (m.winner) {
            result = m.winner === me ? 'win' : 'loss';
            if (m.score) {
              scoreText = isSlot1 ? `${m.score.s1}:${m.score.s2}` : `${m.score.s2}:${m.score.s1}`;
            }
          }
          const opponentLabel = opp.isBye
            ? 'BYE'
            : opp.entry
            ? `${opp.entry.name}${opp.entry.grade ? `(${opp.entry.grade})` : ''}`
            : opp.label;

          summary.matches.push({
            roundIndex: rIdx,
            matchIdx: mIdx,
            roundName: r.roundName,
            match: m,
            opponentLabel,
            result,
            scoreText,
          });
        });
      });
    });

    const finalMatch = rounds[rounds.length - 1]?.matches[0];
    if (finalMatch?.isCoChampion) {
      if (finalMatch.slot1.entry && map.has(finalMatch.slot1.entry.id)) {
        map.get(finalMatch.slot1.entry.id)!.highestRound = '🏆 공동우승';
      }
      if (finalMatch.slot2.entry && map.has(finalMatch.slot2.entry.id)) {
        map.get(finalMatch.slot2.entry.id)!.highestRound = '🏆 공동우승';
      }
    } else if (champion?.entry && map.has(champion.entry.id)) {
      map.get(champion.entry.id)!.highestRound = '🏆 우승';
    }
    return map;
  }, [rounds, champion]);

  const searchMatches = useMemo(() => {
    const q = treeSearch.trim().toLowerCase();
    if (!q) return [];
    const out: BracketPlayerSummary[] = [];
    for (const s of playerMap.values()) {
      const rosterText = (s.entry.roster || []).map((x) => x.name).join(' ').toLowerCase();
      if (
        s.entry.name.toLowerCase().includes(q) ||
        s.entry.club.toLowerCase().includes(q) ||
        rosterText.includes(q)
      ) {
        out.push(s);
        if (out.length >= 20) break;
      }
    }
    return out;
  }, [playerMap, treeSearch]);

  const pinnedSummary = pinnedEntryId ? playerMap.get(pinnedEntryId) || null : null;

  // 추적 중인 선수의 상대방 진입선(보라색)
  const trackedOpponentMatchIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeTrackId) return set;
    const summary = playerMap.get(activeTrackId);
    if (!summary) return set;
    summary.matches.forEach((rec) => {
      if (rec.roundIndex > 0) {
        const prevTop = rounds[rec.roundIndex - 1]?.matches[rec.matchIdx * 2];
        const prevBot = rounds[rec.roundIndex - 1]?.matches[rec.matchIdx * 2 + 1];
        if (prevTop && prevTop.winner?.entry?.id !== activeTrackId && prevTop.winner?.entry?.id) {
          set.add(prevTop.matchId);
        }
        if (prevBot && prevBot.winner?.entry?.id !== activeTrackId && prevBot.winner?.entry?.id) {
          set.add(prevBot.matchId);
        }
      }
    });
    return set;
  }, [activeTrackId, playerMap, rounds]);

  const { placementMap, podium } = useMemo(() => computePodiumAndPlacements(rounds), [rounds]);

  // === 1박스 = 1명 정통 토너먼트 트리 좌표 계산 ===
  const L = rounds.length;
  const firstRoundMatches = rounds[0]?.matches.length || 0;
  const finalRoundIdx = Math.max(0, L - 1);

  const r0BoxW = eventType === 'team' ? 148 : 118;
  const nextBoxW = cardStyle === 'uniform' ? r0BoxW : eventType === 'team' ? 120 : 90;
  const getBoxW = (rIdx: number) => (rIdx === 0 ? r0BoxW : nextBoxW);
  const getBoxH = (rIdx: number) =>
    rIdx === 0 || cardStyle === 'uniform' || sublineMode === 'groupRank' ? 34 : 28;

  const champBoxW = isCompactMode ? 120 : CHAMP_W;
  const champBoxH = isCompactMode ? 58 : CHAMP_H;

  // 좌측 라운드 컬럼 X (0 .. L-1)
  const leftColXs: number[] = [];
  for (let r = 0; r < L; r++) {
    leftColXs[r] = r === 0 ? BADGE_COL_W : leftColXs[r - 1] + getBoxW(r - 1) + CONN_W;
  }

  // 좌우 대칭(split) 또는 우→좌 미러링(rtl) 컬럼 X (L-1 .. 0)
  const centerAxisX =
    L > 0 ? leftColXs[finalRoundIdx] + getBoxW(finalRoundIdx) + CENTER_GAP / 2 : BADGE_COL_W;

  const rightColXs: number[] = new Array(L).fill(0);
  if ((isSplit || isRtl) && L > 0) {
    rightColXs[finalRoundIdx] = isRtl
      ? 8 + champBoxW + CONN_W
      : centerAxisX + CENTER_GAP / 2;
    for (let r = finalRoundIdx - 1; r >= 0; r--) {
      rightColXs[r] = rightColXs[r + 1] + getBoxW(r + 1) + CONN_W;
    }
  }

  const rightBadgeX = (isSplit || isRtl) && L > 0 ? rightColXs[0] + getBoxW(0) + 6 : 0;

  // 세로 높이: 단방향은 전체 슬롯(2 * firstRoundMatches), 좌우 대칭은 절반(firstRoundMatches)
  const slotsPerSide = isSplit ? firstRoundMatches : firstRoundMatches * 2;
  const totalHeight = isSplit
    ? Math.max(slotsPerSide * SLOT_PITCH, 260)
    : Math.max(slotsPerSide * SLOT_PITCH, 160);
  const yPadOffset = (totalHeight - slotsPerSide * SLOT_PITCH) / 2;

  const totalWidth = !L
    ? 0
    : isSplit || isRtl
    ? rightBadgeX + BADGE_COL_W
    : leftColXs[finalRoundIdx] + getBoxW(finalRoundIdx) + CONN_W + champBoxW + 12;

  // PC 자동 화면 폭 맞춤 (32강·64강·동호회 2단 나란히 가로 스크롤 0)
  useEffect(() => {
    if (!totalWidth) return;
    const applyFit = () => setZoom(computeFitZoom(totalWidth));
    const raf = requestAnimationFrame(applyFit);
    window.addEventListener('resize', applyFit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', applyFit);
    };
  }, [totalWidth, layoutMode, cardStyle, isFullscreen, r1Count, forcedDirection]);

  if (!L) return null;

  // slotIdx (0 .. 2*M - 1)가 우측 산(우→좌 흐름)에 속하는지 판별
  const isRightSlot = (rIdx: number, slotIdx: number) => {
    if (isRtl) return true;
    if (!isSplit) return false;
    const halfSlots = rounds[rIdx].matches.length; // 전체 슬롯(2M)의 절반 = M
    return slotIdx >= halfSlots;
  };

  const getSlotX = (rIdx: number, slotIdx: number) =>
    isRightSlot(rIdx, slotIdx) ? rightColXs[rIdx] : leftColXs[rIdx];

  const getSlotCenterY = (rIdx: number, slotIdx: number) => {
    const halfSlots = rounds[rIdx].matches.length;
    const localSlot = isSplit && slotIdx >= halfSlots ? slotIdx - halfSlots : slotIdx;
    return yPadOffset + (localSlot + 0.5) * Math.pow(2, rIdx) * SLOT_PITCH;
  };

  const finalY = isSplit
    ? getSlotCenterY(finalRoundIdx, 0)
    : (getSlotCenterY(finalRoundIdx, 0) + getSlotCenterY(finalRoundIdx, 1)) / 2;

  const champX = isRtl
    ? 8
    : isSplit
    ? centerAxisX - champBoxW / 2
    : leftColXs[finalRoundIdx] + getBoxW(finalRoundIdx) + CONN_W;
  const champTopY = isSplit
    ? Math.max(38, 44 + finalY - champBoxH - 36)
    : 44 + finalY - champBoxH / 2;

  // 선 색상 규칙: 우승=빨강, 준우승=파랑, 4강=초록, 일반 승자=주황, 추적=핑크, 상대=보라
  const getLineStyle = (winnerId: string | null, matchId?: string) => {
    if (activeTrackId && winnerId === activeTrackId) {
      return { stroke: '#db2777', width: 3.4, priority: 5 };
    }
    if (activeTrackId && matchId && trackedOpponentMatchIds.has(matchId)) {
      return { stroke: '#9333ea', width: 2.6, priority: 4 };
    }
    const rank = winnerId ? placementMap.get(winnerId) : undefined;
    if (rank === '우승') return { stroke: '#dc2626', width: 3.2, priority: 4 };
    if (rank === '준우승') return { stroke: '#2563eb', width: 2.8, priority: 3 };
    if (rank === '4강') return { stroke: '#059669', width: 2.4, priority: 2 };
    if (winnerId) return { stroke: '#ea580c', width: 2.0, priority: 1 };
    return { stroke: '#cbd5e1', width: 1.3, priority: 0 };
  };

  const scrollToMatch = (rIdx: number, mIdx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const slotIdx = mIdx * 2;
    const cy = getSlotCenterY(rIdx, slotIdx);
    const mx = getSlotX(rIdx, slotIdx);
    const mw = getBoxW(rIdx);
    const targetLeft = Math.max(0, mx * zoom - el.clientWidth / 2 + (mw * zoom) / 2);
    const targetTop = Math.max(0, (44 + cy) * zoom - el.clientHeight / 2);
    el.scrollTo({ left: targetLeft, top: targetTop, behavior: 'smooth' });
  };

  const selectSearchPlayer = (summary: BracketPlayerSummary) => {
    setPinnedEntryId(summary.entry.id);
    setTreeSearch('');
    const firstMatch = summary.matches[0];
    if (firstMatch) {
      setTimeout(() => scrollToMatch(firstMatch.roundIndex, firstMatch.matchIdx), 60);
    }
  };

  const scrollToRound = (colIdx: number, centerVertical = false) => {
    const el = scrollRef.current;
    if (!el) return;
    const targetX =
      isSplit && colIdx >= finalRoundIdx
        ? centerAxisX - 100
        : colIdx < L
        ? leftColXs[colIdx]
        : champX;
    const targetLeft =
      isSplit && colIdx >= finalRoundIdx
        ? Math.max(0, centerAxisX * zoom - el.clientWidth / 2)
        : Math.max(0, targetX * zoom - 24);
    const targetTop = centerVertical
      ? Math.max(0, (44 + finalY) * zoom - el.clientHeight / 2)
      : el.scrollTop;
    el.scrollTo({ left: targetLeft, top: targetTop, behavior: 'smooth' });
  };

  const finalMatch = rounds[finalRoundIdx]?.matches[0];

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-white flex flex-col overflow-hidden'
          : 'bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden'
      }
    >
      {/* Toolbar */}
      {isCompactMode ? (
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="text-xs md:text-sm font-black text-slate-900 truncate">
            {compactTitle}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setZoom((z) => Math.max(0.35, +(z - 0.1).toFixed(2)))}
              className="h-6 px-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              title="축소"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(computeFitZoom(totalWidth))}
              className="text-[10px] font-black text-slate-700 hover:text-blue-600 w-9 text-center"
              title="화면 폭에 자동 맞춤"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
              className="h-6 px-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              title="확대"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              onClick={() => setIsFullscreen((f) => !f)}
              className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-black inline-flex items-center gap-1"
            >
              {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
          </div>
        </div>
      ) : (
        <div className="px-3 md:px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
          <span className="text-[11px] font-extrabold text-slate-500 shrink-0 hidden sm:inline">빠른 이동:</span>
          {rounds.map((r, idx) => (
            <button
              key={`jump-${r.roundName}`}
              onClick={() => scrollToRound(idx, idx >= L - 2)}
              className="h-7 px-2.5 rounded-full bg-white border border-slate-300 hover:border-blue-500 hover:text-blue-700 text-[11px] font-black text-slate-700 transition whitespace-nowrap shrink-0"
            >
              {r.roundName}
            </button>
          ))}
          <button
            onClick={() => scrollToRound(L, true)}
            className="h-7 px-2.5 rounded-full bg-amber-100 border border-amber-300 hover:bg-amber-200 text-[11px] font-black text-amber-900 transition whitespace-nowrap shrink-0"
          >
            🏆 우승
          </button>
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          {/* A안(동호회 포함) / B안(초슬림) 카드 전환 스위치 */}
          <div className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setCardStyle('ultraslim')}
              className={`h-6 px-2 rounded text-[11px] font-black transition ${
                cardStyle === 'ultraslim'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="1라운드만 동호회 표시, 2라운드부터 1줄 초슬림"
            >
              초슬림
            </button>
            <button
              type="button"
              onClick={() => setCardStyle('uniform')}
              className={`h-6 px-2 rounded text-[11px] font-black transition ${
                cardStyle === 'uniform'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="모든 라운드에 동호회명 표시"
            >
              동호회 포함
            </button>
          </div>

          {/* ⇄ 좌우 대칭 / → 단방향 레이아웃 스위치 */}
          {L >= 2 && r1Count >= 2 && (
            <div className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setLayoutMode('split')}
                className={`h-6 px-2 rounded text-[11px] font-black transition ${
                  layoutMode === 'split'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                ⇄ 좌우 대칭
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('single')}
                className={`h-6 px-2 rounded text-[11px] font-black transition ${
                  layoutMode === 'single'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                → 단방향
              </button>
            </div>
          )}

          {onSimulateBracket && (
            <button
              onClick={() => {
                onSimulateBracket();
                setTimeout(() => scrollToRound(Math.max(0, L - 2), true), 120);
              }}
              className="hidden md:inline-flex h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black items-center gap-1 shadow-sm transition"
            >
              <Dices className="w-3.5 h-3.5" /> 본선 랜덤 완성
            </button>
          )}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setZoom((z) => Math.max(0.35, +(z - 0.1).toFixed(2)))}
              className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-100"
              title="축소"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(computeFitZoom(totalWidth))}
              className="text-[11px] font-black text-slate-700 hover:text-blue-600 w-10 text-center"
              title="클릭하면 화면 폭에 딱 맞게 자동 맞춤"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
              className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-100"
              title="확대"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            onClick={() => setIsFullscreen((f) => !f)}
            className={`h-7 px-2.5 rounded-lg text-[11px] font-black inline-flex items-center gap-1 transition ${
              isFullscreen
                ? 'bg-slate-900 text-white'
                : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
            }`}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" /> 닫기
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" /> 전체화면
              </>
            )}
          </button>
        </div>
      </div>
      )}

      {/* Color Legend + In-Tree Player Search Bar */}
      {!isCompactMode && (
      <div className="px-4 py-2 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-red-700">
            <span className="w-4 h-1 rounded-full bg-red-600 inline-block" /> 우승
          </span>
          <span className="inline-flex items-center gap-1.5 text-blue-700">
            <span className="w-4 h-1 rounded-full bg-blue-600 inline-block" /> 준우승
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-700">
            <span className="w-4 h-1 rounded-full bg-emerald-600 inline-block" /> 공동 3등
          </span>
          <span className="inline-flex items-center gap-1.5 text-orange-700">
            <span className="w-4 h-1 rounded-full bg-orange-600 inline-block" /> 승자(진출)
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="w-4 border-t-2 border-dashed border-slate-400 inline-block" /> 탈락(점선)
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={treeSearch}
            onChange={(e) => setTreeSearch(e.target.value)}
            placeholder="본선 트리 내 선수·동호회 검색..."
            className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:border-rose-500 outline-none"
          />
          {treeSearch && (
            <button
              onClick={() => setTreeSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {treeSearch.trim() && (
            <div className="absolute right-0 left-0 top-9 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto z-50 divide-y divide-slate-100">
              {searchMatches.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-500">
                  본선에 배치된 "{treeSearch}" 선수가 없습니다.
                </div>
              ) : (
                searchMatches.map((s) => (
                  <button
                    key={s.entry.id}
                    onClick={() => selectSearchPlayer(s)}
                    className="w-full text-left px-3 py-2 hover:bg-rose-50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-900 truncate">
                        {s.entry.name}{' '}
                        <span className="text-[11px] font-bold text-blue-600">{s.entry.grade}</span>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 truncate">
                        {s.entry.club}
                      </div>
                    </div>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 shrink-0">
                      {s.highestRound}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Pinned Player Match History Strip */}
      {pinnedSummary && (
        <div className="px-4 py-2.5 bg-rose-50/90 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-black text-rose-800 mr-1">
              📌 {pinnedSummary.entry.name} {pinnedSummary.entry.grade} ({pinnedSummary.entry.club}) ·{' '}
              <span className="underline">{pinnedSummary.highestRound}</span>:
            </span>
            {pinnedSummary.matches.map((rec, i) => (
              <button
                key={`${rec.match.matchId}-${i}`}
                onClick={() => scrollToMatch(rec.roundIndex, rec.matchIdx)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-black border transition inline-flex items-center gap-1 ${
                  rec.result === 'win' || rec.result === 'bye'
                    ? 'bg-white border-rose-300 text-rose-800 hover:bg-rose-100'
                    : rec.result === 'loss'
                    ? 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
                    : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                <span>{rec.roundName}</span>
                <span className="opacity-60">vs</span>
                <span className="text-purple-800">{rec.opponentLabel}</span>
                {rec.scoreText && (
                  <span
                    className={`px-1.5 rounded ${
                      rec.result === 'win' || rec.result === 'bye'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-300 text-slate-700'
                    }`}
                  >
                    {rec.result === 'win' && rec.scoreText !== '공동우승'
                      ? `승 ${rec.scoreText}`
                      : rec.result === 'loss'
                      ? `패 ${rec.scoreText}`
                      : rec.scoreText}
                  </span>
                )}
              </button>
            ))}
          </div>
          <button
            onClick={() => setPinnedEntryId(null)}
            className="h-7 px-2.5 rounded-lg bg-white border border-rose-300 text-rose-700 hover:bg-rose-100 text-[11px] font-black inline-flex items-center gap-1 shrink-0"
          >
            <X className="w-3.5 h-3.5" /> 추적 해제
          </button>
        </div>
      )}

      {/* Scrollable Bracket Canvas */}
      <div
        ref={scrollRef}
        style={{ touchAction: 'pan-x pan-y' }}
        className={`overflow-x-auto overflow-y-auto p-3 md:p-4 bg-slate-50/40 ${
          isFullscreen ? 'flex-1' : 'max-h-[78vh]'
        }`}
      >
        <div
          style={{
            width: `${totalWidth * zoom}px`,
            height: `${(totalHeight + 48) * zoom}px`,
            position: 'relative',
          }}
        >
          <div
            style={{
              width: `${totalWidth}px`,
              height: `${totalHeight + 48}px`,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              position: 'relative',
            }}
          >
            {/* Round Header Row */}
            {isSplit ? (
              <>
                {rounds.map((r, rIdx) => {
                  const colW = getBoxW(rIdx);
                  const isFinal = rIdx === finalRoundIdx;
                  return (
                    <div key={`hdr-split-${r.roundName}`}>
                      <div
                        style={{
                          position: 'absolute',
                          left: `${leftColXs[rIdx]}px`,
                          top: 0,
                          width: `${colW}px`,
                        }}
                        className={`h-7 rounded-md text-[11px] font-black flex items-center justify-center shadow-sm ${
                          isFinal ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-white'
                        }`}
                      >
                        {r.roundName}
                      </div>
                      <div
                        style={{
                          position: 'absolute',
                          left: `${rightColXs[rIdx]}px`,
                          top: 0,
                          width: `${colW}px`,
                        }}
                        className={`h-7 rounded-md text-[11px] font-black flex items-center justify-center shadow-sm ${
                          isFinal ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-white'
                        }`}
                      >
                        {r.roundName}
                      </div>
                    </div>
                  );
                })}
              </>
            ) : (
              <>
                {rounds.map((r, rIdx) => (
                  <div
                    key={`hdr-${r.roundName}`}
                    style={{
                      position: 'absolute',
                      left: `${isRtl ? rightColXs[rIdx] : leftColXs[rIdx]}px`,
                      top: 0,
                      width: `${getBoxW(rIdx)}px`,
                    }}
                    className={`h-7 rounded-md text-[11px] font-black flex items-center justify-center shadow-sm ${
                      rIdx === finalRoundIdx
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    {r.roundName}
                  </div>
                ))}
                <div
                  style={{
                    position: 'absolute',
                    left: `${champX}px`,
                    top: 0,
                    width: `${champBoxW}px`,
                  }}
                  className="h-7 rounded-md bg-amber-500 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1 shadow-sm"
                >
                  <Trophy className="w-3 h-3" /> {isCompactMode ? 'CHAMPION' : '최종 입상'}
                </div>
              </>
            )}

            {/* SVG 정통 ┐/┘ 포크 연결선 레이어 (일반선 -> 강조선 2패스) */}
            <svg
              width={totalWidth}
              height={totalHeight}
              style={{ position: 'absolute', left: 0, top: 44, pointerEvents: 'none' }}
            >
              {[false, true].map((isHighlightPass) => (
                <g key={isHighlightPass ? 'hl' : 'base'}>
                  {rounds.map((r, rIdx) => {
                    // 좌우 대칭의 결승전은 아래 전용 중앙 연결선으로 처리
                    if (isSplit && rIdx === finalRoundIdx) return null;
                    const curW = getBoxW(rIdx);
                    const nextW = rIdx < finalRoundIdx ? getBoxW(rIdx + 1) : champBoxW;

                    return r.matches.map((m, mIdx) => {
                      const topSlotIdx = mIdx * 2;
                      const botSlotIdx = mIdx * 2 + 1;
                      const onRight = isRightSlot(rIdx, topSlotIdx);

                      const yTop = getSlotCenterY(rIdx, topSlotIdx);
                      const yBot = getSlotCenterY(rIdx, botSlotIdx);
                      const yMid = (yTop + yBot) / 2;

                      const x1 = onRight
                        ? getSlotX(rIdx, topSlotIdx)
                        : getSlotX(rIdx, topSlotIdx) + curW;
                      const xMid = onRight ? x1 - CONN_W / 2 : x1 + CONN_W / 2;
                      const x2 =
                        rIdx < finalRoundIdx
                          ? onRight
                            ? getSlotX(rIdx + 1, mIdx) + nextW
                            : getSlotX(rIdx + 1, mIdx)
                          : isRtl
                          ? champX + champBoxW
                          : champX;

                      const hasWinner = Boolean(m.winner);
                      const winId = m.winner?.entry?.id || null;
                      const winStyle = getLineStyle(winId, m.matchId);
                      const isHl = winStyle.priority >= 2;

                      // 단방향 결승 공동우승 시 양쪽 다 우승 빨간 실선!
                      if (m.isCoChampion) {
                        const coStyle = getLineStyle(m.slot1.entry?.id || null, m.matchId);
                        const coHl = coStyle.priority >= 2;
                        return (
                          <g key={`fork-${m.matchId}-${isHighlightPass ? 'h' : 'b'}`}>
                            {coHl === isHighlightPass && (
                              <>
                                <path
                                  d={`M ${x1} ${yTop} H ${xMid} V ${yMid} H ${x2}`}
                                  fill="none"
                                  stroke={coStyle.stroke}
                                  strokeWidth={coStyle.width}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                                <path
                                  d={`M ${x1} ${yBot} H ${xMid} V ${yMid}`}
                                  fill="none"
                                  stroke={coStyle.stroke}
                                  strokeWidth={coStyle.width}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </>
                            )}
                          </g>
                        );
                      }

                      if (!hasWinner) {
                        return !isHighlightPass ? (
                          <g key={`fork-${m.matchId}-wait`}>
                            <path
                              d={`M ${x1} ${yTop} H ${xMid} V ${yMid} H ${x2}`}
                              fill="none"
                              stroke="#cbd5e1"
                              strokeWidth={1.3}
                            />
                            <path
                              d={`M ${x1} ${yBot} H ${xMid} V ${yMid}`}
                              fill="none"
                              stroke="#cbd5e1"
                              strokeWidth={1.3}
                            />
                          </g>
                        ) : null;
                      }

                      const winIsTop = m.winner === m.slot1;
                      const yWin = winIsTop ? yTop : yBot;
                      const yLose = winIsTop ? yBot : yTop;
                      const loserSlot = winIsTop ? m.slot2 : m.slot1;

                      return (
                        <g key={`fork-${m.matchId}-${isHighlightPass ? 'h' : 'b'}`}>
                          {/* 패자 점선 (BYE가 아닐 때만 깔끔하게 정중앙 yMid에서 합류!) */}
                          {!isHighlightPass && !loserSlot.isBye && (
                            <path
                              d={`M ${x1} ${yLose} H ${xMid} V ${yMid}`}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth={1.6}
                              strokeDasharray="4 3"
                            />
                          )}
                          {/* 승자 정통 포크 실선 (─┐ 또는 ─┘ 한 번만 꺾여 다음 박스 정중앙으로 직결!) */}
                          {isHl === isHighlightPass && (
                            <path
                              d={`M ${x1} ${yWin} H ${xMid} V ${yMid} H ${x2}`}
                              fill="none"
                              stroke={winStyle.stroke}
                              strokeWidth={winStyle.width}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                        </g>
                      );
                    });
                  })}

                  {/* 좌우 대칭 모드: 중앙 결승 좌측 선수 <-> 우측 선수 & 위쪽 입상 박스 수직 연결선 */}
                  {isSplit && finalMatch && (() => {
                    const leftEndX = leftColXs[finalRoundIdx] + getBoxW(finalRoundIdx);
                    const rightStartX = rightColXs[finalRoundIdx];
                    const yStemTop = champTopY - 44 + CHAMP_H;

                    const leftId = finalMatch.slot1.entry?.id || null;
                    const rightId = finalMatch.slot2.entry?.id || null;

                    const leftWon = Boolean(
                      finalMatch.isCoChampion || finalMatch.winner === finalMatch.slot1
                    );
                    const rightWon = Boolean(
                      finalMatch.isCoChampion || finalMatch.winner === finalMatch.slot2
                    );

                    const leftStyle = getLineStyle(leftWon ? leftId : null, finalMatch.matchId);
                    const rightStyle = getLineStyle(rightWon ? rightId : null, finalMatch.matchId);
                    const stemStyle = getLineStyle(
                      finalMatch.winner?.entry?.id || null,
                      finalMatch.matchId
                    );

                    return (
                      <g key={`split-final-${isHighlightPass ? 'h' : 'b'}`}>
                        {/* 좌측 결승 진출자 -> 중앙 */}
                        {leftWon ? (
                          leftStyle.priority >= 2 === isHighlightPass && (
                            <path
                              d={`M ${leftEndX} ${finalY} H ${centerAxisX}`}
                              fill="none"
                              stroke={leftStyle.stroke}
                              strokeWidth={leftStyle.width}
                              strokeLinecap="round"
                            />
                          )
                        ) : (
                          !isHighlightPass && (
                            <path
                              d={`M ${leftEndX} ${finalY} H ${centerAxisX}`}
                              fill="none"
                              stroke={finalMatch.winner ? '#94a3b8' : '#cbd5e1'}
                              strokeWidth={finalMatch.winner ? 1.6 : 1.3}
                              strokeDasharray={finalMatch.winner ? '4 3' : undefined}
                            />
                          )
                        )}
                        {/* 우측 결승 진출자 -> 중앙 */}
                        {rightWon ? (
                          rightStyle.priority >= 2 === isHighlightPass && (
                            <path
                              d={`M ${rightStartX} ${finalY} H ${centerAxisX}`}
                              fill="none"
                              stroke={rightStyle.stroke}
                              strokeWidth={rightStyle.width}
                              strokeLinecap="round"
                            />
                          )
                        ) : (
                          !isHighlightPass && (
                            <path
                              d={`M ${rightStartX} ${finalY} H ${centerAxisX}`}
                              fill="none"
                              stroke={finalMatch.winner ? '#94a3b8' : '#cbd5e1'}
                              strokeWidth={finalMatch.winner ? 1.6 : 1.3}
                              strokeDasharray={finalMatch.winner ? '4 3' : undefined}
                            />
                          )
                        )}
                        {/* 중앙 -> 위쪽 입상 박스 수직 실선 */}
                        {(stemStyle.priority >= 2) === isHighlightPass && (
                          <path
                            d={`M ${centerAxisX} ${finalY} V ${yStemTop}`}
                            fill="none"
                            stroke={finalMatch.winner ? stemStyle.stroke : '#cbd5e1'}
                            strokeWidth={finalMatch.winner ? stemStyle.width : 1.3}
                            strokeLinecap="round"
                          />
                        )}
                      </g>
                    );
                  })()}
                </g>
              ))}
            </svg>

            {/* 외곽 입상 배지 컬럼 (1라운드 선수 옆 좌·우 외곽) */}
            {rounds[0]?.matches.map((m, mIdx) =>
              [m.slot1, m.slot2].map((slot, sIdx) => {
                const entryId = slot.entry?.id;
                if (!entryId) return null;
                const rank = placementMap.get(entryId);
                if (!rank) return null;

                const slotIdx = mIdx * 2 + sIdx;
                const cy = getSlotCenterY(0, slotIdx);
                const onRightEdge = isRightSlot(0, slotIdx);

                const badgeStyle =
                  rank === '우승'
                    ? 'bg-red-600 text-white shadow-sm'
                    : rank === '준우승'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : rank === '4강'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : rank === '8강'
                    ? 'bg-slate-600 text-white'
                    : 'bg-slate-100 text-slate-600 border border-slate-300';

                return (
                  <button
                    key={`badge-${m.matchId}-${sIdx}`}
                    onClick={() => {
                      const s = playerMap.get(entryId);
                      if (s) selectSearchPlayer(s);
                    }}
                    onMouseEnter={() => setHoveredEntryId(entryId)}
                    onMouseLeave={() => setHoveredEntryId(null)}
                    style={{
                      position: 'absolute',
                      left: `${onRightEdge ? rightBadgeX : 0}px`,
                      top: `${44 + cy - 10}px`,
                      width: `${BADGE_COL_W - 6}px`,
                      height: '20px',
                    }}
                    className={`rounded text-[10px] font-black flex items-center justify-center transition hover:scale-105 ${badgeStyle}`}
                    title={`${slot.entry!.name} (${rank}) — 클릭하여 전체 경로 추적`}
                  >
                    {rank === '4강' ? '3등' : rank}
                  </button>
                );
              })
            )}

            {/* 개별 선수 박스 레이어 (1박스 = 1명!) */}
            {rounds.map((r, rIdx) => {
              const boxW = getBoxW(rIdx);
              const boxH = getBoxH(rIdx);
              const showSubline = rIdx === 0 || cardStyle === 'uniform' || sublineMode === 'groupRank';

              return r.matches.map((m, mIdx) => {
                const isByeMatch = m.slot1.isBye || m.slot2.isBye;
                const canInput = !isByeMatch && Boolean(m.slot1.entry && m.slot2.entry);
                const isTrackedMatch = Boolean(
                  activeTrackId &&
                    (m.slot1.entry?.id === activeTrackId || m.slot2.entry?.id === activeTrackId)
                );

                return [
                  { slot: m.slot1, isWin: Boolean(m.isCoChampion) || m.winner === m.slot1, score: m.score?.s1 },
                  { slot: m.slot2, isWin: Boolean(m.isCoChampion) || m.winner === m.slot2, score: m.score?.s2 },
                ].map((row, sIdx) => {
                  const slotIdx = mIdx * 2 + sIdx;
                  const cy = getSlotCenterY(rIdx, slotIdx);
                  const left = getSlotX(rIdx, slotIdx);
                  const top = 44 + cy - boxH / 2;

                  const entryId = row.slot.entry?.id || null;
                  const isLost = Boolean(m.winner) && !row.isWin && !row.slot.isBye;
                  const isTrackedRow = Boolean(activeTrackId && entryId === activeTrackId);
                  const isOpponentOfTracked = Boolean(
                    isTrackedMatch && !isTrackedRow && !row.slot.isBye && row.slot.entry
                  );
                  const rank = entryId ? placementMap.get(entryId) : undefined;
                  const isChampWin = rank === '우승' && row.isWin;
                  const isRunnerUpWin = rank === '준우승' && row.isWin;
                  const isSemiWin = rank === '4강' && row.isWin;

                  return (
                    <div
                      key={`${m.matchId}-slot-${sIdx}`}
                      onClick={() => canInput && onSelectMatch(m)}
                      onMouseEnter={() => entryId && setHoveredEntryId(entryId)}
                      onMouseLeave={() => setHoveredEntryId(null)}
                      title={
                        row.slot.entry
                          ? sublineMode === 'groupRank'
                            ? `${row.slot.entry.name} ${row.slot.entry.grade} · ${row.slot.label}`
                            : `${row.slot.entry.name} ${row.slot.entry.grade} (${row.slot.entry.club}) · ${row.slot.label}`
                          : row.slot.label
                      }
                      style={{
                        position: 'absolute',
                        left: `${left}px`,
                        top: `${top}px`,
                        width: `${boxW}px`,
                        height: `${boxH}px`,
                      }}
                      className={`rounded-[4px] border border-l-[3px] px-1.5 flex items-center justify-between gap-1 overflow-hidden shadow-2xs transition ${
                        canInput ? 'cursor-pointer hover:shadow-md' : ''
                      } ${
                        isTrackedRow
                          ? 'bg-pink-100 border-pink-500 border-l-pink-600 ring-1 ring-pink-300'
                          : isOpponentOfTracked
                          ? 'bg-purple-100/80 border-purple-400 border-l-purple-600'
                          : isChampWin
                          ? 'bg-amber-100/95 border-amber-400 border-l-red-600'
                          : isRunnerUpWin
                          ? 'bg-blue-100/90 border-blue-400 border-l-blue-600'
                          : isSemiWin
                          ? 'bg-emerald-100/85 border-emerald-400 border-l-emerald-600'
                          : row.isWin
                          ? 'bg-orange-50/95 border-orange-300 border-l-orange-500'
                          : isLost
                          ? 'bg-slate-100/90 border-slate-300 border-l-slate-300'
                          : row.slot.isBye
                          ? 'bg-slate-50/70 border-dashed border-slate-200 border-l-slate-200'
                          : 'bg-white border-slate-300 border-l-slate-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[11px] truncate leading-tight ${
                            row.slot.isBye
                              ? 'text-slate-400 italic font-semibold'
                              : isTrackedRow
                              ? 'text-pink-800 font-black'
                              : isOpponentOfTracked
                              ? 'text-purple-900 font-extrabold'
                              : isChampWin
                              ? 'text-red-700 font-black'
                              : isRunnerUpWin
                              ? 'text-blue-800 font-black'
                              : isSemiWin
                              ? 'text-emerald-800 font-black'
                              : row.isWin
                              ? 'text-orange-800 font-black'
                              : isLost
                              ? 'text-slate-700 font-bold'
                              : row.slot.entry
                              ? 'text-slate-900 font-black'
                              : 'text-slate-400 font-bold'
                          }`}
                        >
                          {row.slot.isBye
                            ? 'BYE'
                            : row.slot.entry
                            ? `${isChampWin ? '👑' : isOpponentOfTracked ? '⚔️' : ''}${row.slot.entry.name} ${row.slot.entry.grade}`
                            : row.slot.label}
                        </div>
                        {showSubline && row.slot.entry && eventType === 'singles' && (
                          <div className="text-[9.5px] font-semibold text-slate-500 truncate leading-tight">
                            {sublineMode === 'groupRank' ? row.slot.label : row.slot.entry.club}
                          </div>
                        )}
                        {showSubline &&
                          row.slot.entry &&
                          eventType === 'team' &&
                          row.slot.entry.roster &&
                          row.slot.entry.roster.length > 0 && (
                            <div className="text-[9.5px] font-semibold text-slate-500 truncate leading-tight">
                              {row.slot.entry.roster
                                .map((rm) => {
                                  const g = rm.grade
                                    ? rm.grade
                                        .replace('선수부', 'S')
                                        .replace('희망부', '희')
                                        .replace('부', '')
                                    : '';
                                  return `${rm.name}${g}`;
                                })
                                .join('·')}
                            </div>
                          )}
                      </div>
                      <span
                        className={`text-[11px] font-black shrink-0 min-w-[14px] text-right ${
                          isTrackedRow
                            ? 'text-pink-700'
                            : isChampWin
                            ? 'text-red-700'
                            : isRunnerUpWin
                            ? 'text-blue-700'
                            : isSemiWin
                            ? 'text-emerald-700'
                            : row.isWin
                            ? 'text-orange-700'
                            : isLost
                            ? 'text-slate-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {m.isCoChampion
                          ? '공동'
                          : row.score !== undefined
                          ? row.score
                          : isByeMatch && row.isWin
                          ? '승'
                          : ''}
                      </span>
                    </div>
                  );
                });
              });
            })}

            {/* 좌우 대칭 중앙 결승 클릭 배지 (결승 점수 입력/공동우승 원터치) */}
            {isSplit && finalMatch && Boolean(finalMatch.slot1.entry && finalMatch.slot2.entry) && (
              <button
                type="button"
                onClick={() => onSelectMatch(finalMatch)}
                style={{
                  position: 'absolute',
                  left: `${centerAxisX - 24}px`,
                  top: `${44 + finalY - 12}px`,
                  width: '48px',
                  height: '24px',
                }}
                className={`rounded-full text-[10px] font-black border shadow-sm flex items-center justify-center transition hover:scale-105 ${
                  finalMatch.isCoChampion
                    ? 'bg-red-600 text-white border-red-700'
                    : finalMatch.score
                    ? 'bg-white text-slate-900 border-amber-500'
                    : 'bg-amber-400 text-slate-950 border-amber-500'
                }`}
                title="결승 점수 입력 / 공동우승 처리"
              >
                {finalMatch.isCoChampion
                  ? '공동'
                  : finalMatch.score
                  ? `${finalMatch.score.s1}:${finalMatch.score.s2}`
                  : '결승'}
              </button>
            )}

            {/* 최종 입상 박스 (컴팩트 모드: CHAMPION 카드 / 일반 모드: 우승·준우승·공동 3등) */}
            {isCompactMode ? (
              <div
                style={{
                  position: 'absolute',
                  left: `${champX}px`,
                  top: `${champTopY}px`,
                  width: `${champBoxW}px`,
                  height: `${champBoxH}px`,
                }}
                className={`rounded-lg border-2 flex flex-col items-center justify-center text-center px-2 py-1 shadow-sm overflow-hidden ${
                  podium.champion
                    ? 'bg-gradient-to-br from-amber-100 to-yellow-200 border-amber-500 text-slate-900'
                    : 'bg-white border-dashed border-slate-300 text-slate-400'
                }`}
              >
                <div className="text-[9.5px] font-black text-red-600 tracking-wider leading-none mb-1">
                  {podium.coChampions?.length === 2 ? 'CO-CHAMPION' : 'CHAMPION'}
                </div>
                {podium.coChampions?.length === 2 ? (
                  <div className="text-xs font-black text-slate-900 truncate w-full">
                    {podium.coChampions[0].name}·{podium.coChampions[1].name}
                  </div>
                ) : podium.champion ? (
                  <>
                    <div className="text-sm font-black text-slate-950 truncate w-full leading-tight">
                      {podium.champion.name}{' '}
                      <span className="text-[11px] text-red-600">{podium.champion.grade}</span>
                    </div>
                    {sublineMode === 'groupRank' && champion?.label && (
                      <div className="text-[10px] font-bold text-slate-600 truncate w-full leading-tight mt-0.5">
                        {champion.label}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-[11px] font-bold">우승 대기</div>
                )}
              </div>
            ) : (
            <div
              style={{
                position: 'absolute',
                left: `${champX}px`,
                top: `${champTopY}px`,
                width: `${champBoxW}px`,
                height: `${champBoxH}px`,
              }}
              className={`rounded-xl border-2 flex flex-col justify-center items-center text-center px-3 py-2 shadow-md overflow-hidden ${
                podium.champion || podium.semis.length > 0
                  ? 'bg-gradient-to-br from-amber-50 via-yellow-50 to-amber-100 border-amber-500 text-slate-900'
                  : 'bg-white border-dashed border-slate-300 text-slate-400'
              }`}
            >
              {podium.champion || podium.semis.length > 0 ? (
                <div className="w-full space-y-1.5">
                  {/* 우승 / 공동우승 (가장 크게 강조!) */}
                  <div className="flex items-center justify-center gap-1.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-xs font-black shrink-0 shadow-xs">
                      {podium.coChampions?.length === 2 ? '🏆 공동우승' : '🏆 우승'}
                    </span>
                    <span
                      className={`font-black text-red-700 truncate leading-tight ${
                        podium.coChampions?.length === 2 ? 'text-base' : 'text-lg'
                      }`}
                    >
                      {podium.coChampions?.length === 2
                        ? `${podium.coChampions[0].name} · ${podium.coChampions[1].name}`
                        : podium.champion
                        ? `${podium.champion.name}${podium.champion.grade ? ` ${podium.champion.grade}` : ''}`
                        : '대기 중'}
                    </span>
                  </div>

                  {/* 준우승 */}
                  {!(podium.coChampions?.length === 2) && (
                    <div className="flex items-center justify-center gap-1.5 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[11px] font-black shrink-0">
                        🥈 준우승
                      </span>
                      <span className="text-sm font-extrabold text-slate-900 truncate leading-tight">
                        {podium.runnerUp
                          ? `${podium.runnerUp.name}${podium.runnerUp.grade ? ` ${podium.runnerUp.grade}` : ''}`
                          : '대기 중'}
                      </span>
                    </div>
                  )}

                  {/* 공동 3등 */}
                  <div className="flex items-center justify-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10.5px] font-black shrink-0">
                      🥉 공동 3등
                    </span>
                    <span className="text-[13px] font-bold text-slate-700 truncate leading-tight">
                      {podium.semis.length > 0
                        ? podium.semis.map((e) => e.name).join(' · ')
                        : '대기 중'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center">
                  <Trophy className="w-5 h-5 mb-1 text-slate-300" />
                  <div className="text-xs font-bold">우승 · 준우승 · 공동 3등</div>
                </div>
              )}
            </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
