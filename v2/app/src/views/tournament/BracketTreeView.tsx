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
}

const UNIT_H = 70; // Round 0 vertical pitch per match (다이어트: 92 -> 70)
const CONN_W = 22; // 연결선 폭 (34 -> 22)
const BADGE_COL_W = 46; // 좌/우 입상 배지 여백 (60 -> 46)
const CHAMP_W = 196; // 우승·준우승·공동 3등 통합 입상 박스 폭
const CHAMP_H = 104; // 우승·준우승·공동 3등 통합 입상 박스 높이

export function BracketTreeView({
  rounds,
  champion,
  eventType,
  onSelectMatch,
  onSimulateBracket,
}: BracketTreeViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const r1Count = rounds[0]?.matches.length || 0;
  const computeDefaultLayout = (): 'split' | 'single' => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    return isDesktop && rounds.length >= 2 && r1Count <= 32 ? 'split' : 'single';
  };
  const [layoutMode, setLayoutMode] = useState<'split' | 'single'>(computeDefaultLayout);
  const [cardStyle, setCardStyle] = useState<'ultraslim' | 'uniform'>('ultraslim');
  const isSplit = layoutMode === 'split' && rounds.length >= 2 && r1Count >= 2;

  const computeDefaultZoom = (split = isSplit) => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile) return r1Count >= 64 ? 0.65 : 0.8;
    if (split) {
      if (r1Count >= 64) return 0.7;
      if (r1Count >= 32) return 0.85;
      return 0.95;
    }
    return r1Count >= 64 ? 0.85 : 1;
  };
  const [zoom, setZoom] = useState<number>(() => computeDefaultZoom(computeDefaultLayout() === 'split'));
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hoveredEntryId, setHoveredEntryId] = useState<string | null>(null);
  const [pinnedEntryId, setPinnedEntryId] = useState<string | null>(null);
  const [treeSearch, setTreeSearch] = useState<string>('');

  const activeTrackId = hoveredEntryId || pinnedEntryId;

  useEffect(() => {
    const nextLayout = computeDefaultLayout();
    setLayoutMode(nextLayout);
    setZoom(computeDefaultZoom(nextLayout === 'split' && rounds.length >= 2 && r1Count >= 2));
    setPinnedEntryId(null);
    setTreeSearch('');
  }, [r1Count, rounds[0]?.matches[0]?.slot1?.entry?.id]);

  // 공용 두 손가락 핀치 줌 훅 연동 (35% ~ 150%)
  usePinchZoom({
    scrollRef,
    zoom,
    setZoom,
    minZoom: 0.35,
    maxZoom: 1.5,
    deps: [isFullscreen],
  });

  // 현재 본선 트리에 배치된 모든 선수와 각 선수의 라운드별 경기·상대 이력 인덱싱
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

    if (champion?.entry && map.has(champion.entry.id)) {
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

  // 추적 중인 선수가 상대한(대결한) 선수들의 ID 집합 (상대방 진입선도 연보라색으로 함께 표시!)
  const trackedOpponentMatchIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeTrackId) return set;
    const summary = playerMap.get(activeTrackId);
    if (!summary) return set;
    summary.matches.forEach((rec) => {
      if (rec.roundIndex > 0) {
        // 이전 라운드에서 현재 매치의 상대방이 올라온 매치 ID 기록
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

  // 최종 입상(우승 / 준우승 / 4강 / 8강) 공용 코어 함수로 자동 집계
  const { placementMap, podium } = useMemo(() => computePodiumAndPlacements(rounds), [rounds]);

  if (!rounds.length) return null;

  const championId = champion?.entry?.id || null;
  const firstRoundCount = rounds[0].matches.length;
  const finalRoundIdx = rounds.length - 1;
  const halfRounds = finalRoundIdx; // 결승 이전 라운드 수
  const halfFirstRoundCount = Math.max(1, firstRoundCount / 2);

  // A안(uniform: 모든 라운드 동호회 포함 슬림) vs B안(ultraslim: 2라운드부터 초슬림 1줄 카드)
  const r0CardW = eventType === 'team' ? 176 : 148;
  const nextCardW =
    cardStyle === 'uniform' ? r0CardW : eventType === 'team' ? 142 : 114;
  const getRoundW = (rIdx: number) => (rIdx === 0 ? r0CardW : nextCardW);
  const getRoundH = (rIdx: number) =>
    rIdx === 0 || cardStyle === 'uniform' ? 58 : 50;
  const getRowOffset = (rIdx: number) => getRoundH(rIdx) / 4;

  // 단방향 & 좌우대칭 각 라운드 X 좌표 사전 계산
  const leftColXs: number[] = [];
  for (let r = 0; r < rounds.length; r++) {
    leftColXs[r] = r === 0 ? BADGE_COL_W : leftColXs[r - 1] + getRoundW(r - 1) + CONN_W;
  }

  const centerFinalX =
    halfRounds > 0 ? leftColXs[halfRounds - 1] + getRoundW(halfRounds - 1) + CONN_W : BADGE_COL_W;

  const rightColXs: number[] = new Array(rounds.length).fill(0);
  if (isSplit) {
    for (let r = halfRounds - 1; r >= 0; r--) {
      rightColXs[r] =
        r === halfRounds - 1
          ? centerFinalX + getRoundW(finalRoundIdx) + CONN_W
          : rightColXs[r + 1] + getRoundW(r + 1) + CONN_W;
    }
  }

  const rightBadgeX = isSplit ? rightColXs[0] + getRoundW(0) + 6 : 0;

  // 레이아웃 모드별 캔버스 크기
  const totalHeight = isSplit
    ? Math.max(halfFirstRoundCount * UNIT_H, 270)
    : firstRoundCount * UNIT_H;

  const totalWidth = isSplit
    ? rightBadgeX + BADGE_COL_W
    : leftColXs[finalRoundIdx] + getRoundW(finalRoundIdx) + CONN_W + CHAMP_W + 12;

  const isRightSideMatch = (rIdx: number, mIdx: number) => {
    if (!isSplit || rIdx === finalRoundIdx) return false;
    const half = rounds[rIdx].matches.length / 2;
    return mIdx >= half;
  };

  const getMatchX = (rIdx: number, mIdx: number) => {
    if (!isSplit) return leftColXs[rIdx];
    if (rIdx === finalRoundIdx) return centerFinalX;
    return isRightSideMatch(rIdx, mIdx) ? rightColXs[rIdx] : leftColXs[rIdx];
  };

  const getMatchCenterY = (rIdx: number, mIdx: number) => {
    if (!isSplit) {
      return (mIdx + 0.5) * Math.pow(2, rIdx) * UNIT_H;
    }
    if (rIdx === finalRoundIdx) {
      return Math.max(totalHeight / 2 + 44, 185);
    }
    const half = rounds[rIdx].matches.length / 2;
    const localIdx = mIdx >= half ? mIdx - half : mIdx;
    const rawSpan = halfFirstRoundCount * UNIT_H;
    const yOffset = (totalHeight - rawSpan) / 2;
    return yOffset + (localIdx + 0.5) * Math.pow(2, rIdx) * UNIT_H;
  };

  // 승자가 위쪽 슬롯이면 상단 행(-rowOffset), 아래쪽 슬롯이면 하단 행(+rowOffset)에서 선이 출발
  const getWinnerExitY = (m: BracketMatch | undefined, centerY: number, rIdx: number) => {
    const off = getRowOffset(rIdx);
    if (!m?.winner) return centerY;
    if (m.winner === m.slot1) return centerY - off;
    if (m.winner === m.slot2) return centerY + off;
    return centerY;
  };

  const getLoserExitY = (m: BracketMatch | undefined, centerY: number, rIdx: number) => {
    const off = getRowOffset(rIdx);
    if (!m?.winner) return null;
    if (m.winner === m.slot1) return centerY + off;
    if (m.winner === m.slot2) return centerY - off;
    return null;
  };

  // 선 색상 규칙: 4강 이상(우승=빨강, 준우승=파랑, 4강=초록) 전용 색, 일반 승자=주황 실선, 탈락=회색 점선
  const getLineStyle = (winnerId: string | null, matchId?: string) => {
    if (activeTrackId && winnerId === activeTrackId) {
      return { stroke: '#db2777', width: 3.6, priority: 5 };
    }
    if (activeTrackId && matchId && trackedOpponentMatchIds.has(matchId)) {
      return { stroke: '#9333ea', width: 2.6, priority: 4 };
    }
    const rank = winnerId ? placementMap.get(winnerId) : undefined;
    if (rank === '우승') {
      return { stroke: '#dc2626', width: 3.4, priority: 4 };
    }
    if (rank === '준우승') {
      return { stroke: '#2563eb', width: 2.9, priority: 3 };
    }
    if (rank === '4강') {
      return { stroke: '#059669', width: 2.5, priority: 2 };
    }
    if (winnerId) {
      return { stroke: '#ea580c', width: 2.0, priority: 1 };
    }
    return { stroke: '#cbd5e1', width: 1.3, priority: 0 };
  };

  const getColX = (rIdx: number) =>
    rIdx < leftColXs.length
      ? leftColXs[rIdx]
      : leftColXs[finalRoundIdx] + getRoundW(finalRoundIdx) + CONN_W;

  const finalCenterY = getMatchCenterY(finalRoundIdx, 0);
  const champX = isSplit
    ? centerFinalX + (getRoundW(finalRoundIdx) - CHAMP_W) / 2
    : leftColXs[finalRoundIdx] + getRoundW(finalRoundIdx) + CONN_W;
  const champTopY = isSplit
    ? Math.max(40, 44 + finalCenterY - getRoundH(finalRoundIdx) / 2 - CHAMP_H - 18)
    : 44 + finalCenterY - CHAMP_H / 2;

  const scrollToMatch = (rIdx: number, mIdx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const cy = getMatchCenterY(rIdx, mIdx);
    const mx = getMatchX(rIdx, mIdx);
    const mw = getRoundW(rIdx);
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
      isSplit && colIdx >= finalRoundIdx ? centerFinalX : getColX(colIdx);
    const targetW = colIdx < rounds.length ? getRoundW(colIdx) : CHAMP_W;
    const targetLeft =
      isSplit && colIdx >= finalRoundIdx
        ? Math.max(0, targetX * zoom - el.clientWidth / 2 + (targetW * zoom) / 2)
        : Math.max(0, targetX * zoom - 24);
    const targetTop = centerVertical
      ? Math.max(0, (44 + finalCenterY) * zoom - el.clientHeight / 2)
      : el.scrollTop;
    el.scrollTo({ left: targetLeft, top: targetTop, behavior: 'smooth' });
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-white flex flex-col overflow-hidden'
          : 'bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden'
      }
    >
      {/* Toolbar */}
      <div className="px-3 md:px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
          <span className="text-[11px] font-extrabold text-slate-500 shrink-0 hidden sm:inline">빠른 이동:</span>
          {rounds.map((r, idx) => (
            <button
              key={`jump-${r.roundName}`}
              onClick={() => scrollToRound(idx, idx >= rounds.length - 2)}
              className="h-7 px-2.5 rounded-full bg-white border border-slate-300 hover:border-blue-500 hover:text-blue-700 text-[11px] font-black text-slate-700 transition whitespace-nowrap shrink-0"
            >
              {r.roundName}
            </button>
          ))}
          <button
            onClick={() => scrollToRound(rounds.length, true)}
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
              title="B안: 1라운드만 동호회 표시, 2라운드부터 1줄 초슬림"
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
              title="A안: 모든 라운드에 동호회명 표시 (슬림 균일폭)"
            >
              동호회 포함
            </button>
          </div>
          {/* ⇄ 좌우 대칭 / → 단방향 레이아웃 스위치 */}
          {rounds.length >= 2 && r1Count >= 2 && (
            <div className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setLayoutMode('split');
                  setZoom(computeDefaultZoom(true));
                }}
                className={`h-6 px-2 rounded text-[11px] font-black transition ${
                  layoutMode === 'split'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
                title="좌우 대칭형 (양쪽에서 중앙 결승으로 모임 · 세로 길이 50% 압축)"
              >
                ⇄ 좌우 대칭
              </button>
              <button
                type="button"
                onClick={() => {
                  setLayoutMode('single');
                  setZoom(computeDefaultZoom(false));
                }}
                className={`h-6 px-2 rounded text-[11px] font-black transition ${
                  layoutMode === 'single'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
                title="단방향형 (왼쪽에서 오른쪽으로 한 방향 진행)"
              >
                → 단방향
              </button>
            </div>
          )}
          {onSimulateBracket && (
            <button
              onClick={() => {
                onSimulateBracket();
                setTimeout(() => scrollToRound(Math.max(0, rounds.length - 2), true), 120);
              }}
              className="hidden md:inline-flex h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black items-center gap-1 shadow-sm transition"
              title="본선 전체를 랜덤 점수로 우승자까지 한 번에 시뮬레이션합니다"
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
            <span className="text-[11px] font-black text-slate-700 w-9 text-center">
              {Math.round(zoom * 100)}%
            </span>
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
            title="스마트폰/태블릿에서 트리 대진표를 화면 가득 채워 봅니다"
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

      {/* Color Legend + In-Tree Player Search Bar */}
      <div className="px-4 py-2 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-red-700">
            <span className="w-4 h-1 rounded-full bg-red-600 inline-block" /> 우승
          </span>
          <span className="inline-flex items-center gap-1.5 text-blue-700">
            <span className="w-4 h-1 rounded-full bg-blue-600 inline-block" /> 준우승
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-700">
            <span className="w-4 h-1 rounded-full bg-emerald-600 inline-block" /> 4강
          </span>
          <span className="inline-flex items-center gap-1.5 text-orange-700">
            <span className="w-4 h-1 rounded-full bg-orange-600 inline-block" /> 승자(진출)
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="w-4 border-t-2 border-dashed border-slate-400 inline-block" /> 탈락(점선)
          </span>
        </div>

        {/* 트리 내 본선 선수 검색창 */}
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

      {/* Pinned Player Match History Strip (누구랑 진행했는지 한눈에 보기 + 클릭 이동) */}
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
                title="클릭하면 트리에서 이 경기로 이동합니다"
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
                    {rec.result === 'win' ? `승 ${rec.scoreText}` : rec.result === 'loss' ? `패 ${rec.scoreText}` : rec.scoreText}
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

      {/* 최종 입상 요약 바 (우승·준우승·4강·8강 클릭 시 경로 추적!) */}
      {(podium.champion || podium.semis.length > 0 || podium.quarters.length > 0) && (
        <div className="px-4 py-2 bg-amber-50/70 border-b border-amber-200/80 flex flex-wrap items-center gap-2 text-[11px] font-bold">
          {podium.coChampions && podium.coChampions.length === 2 ? (
            <div className="inline-flex flex-wrap items-center gap-1">
              <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-black shadow-sm">
                🏆 공동우승
              </span>
              {podium.coChampions.map((e) => (
                <button
                  key={e.id}
                  onClick={() => {
                    const s = playerMap.get(e.id);
                    if (s) selectSearchPlayer(s);
                  }}
                  className="px-2 py-0.5 rounded-full bg-red-50 border border-red-300 text-red-800 hover:bg-red-100 font-black transition"
                >
                  {e.name}
                </button>
              ))}
            </div>
          ) : (
            podium.champion && (
              <button
                onClick={() => {
                  const s = playerMap.get(podium.champion!.id);
                  if (s) selectSearchPlayer(s);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white font-black shadow-sm hover:bg-red-700 transition"
              >
                <span>우승</span>
                <span>{podium.champion.name}</span>
              </button>
            )
          )}
          {podium.runnerUp && (
            <button
              onClick={() => {
                const s = playerMap.get(podium.runnerUp!.id);
                if (s) selectSearchPlayer(s);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white font-black shadow-sm hover:bg-blue-700 transition"
            >
              <span>준우승</span>
              <span>{podium.runnerUp.name}</span>
            </button>
          )}
          {podium.semis.length > 0 && (
            <div className="inline-flex flex-wrap items-center gap-1">
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black">
                공동 3등
              </span>
              {podium.semis.map((e) => (
                <button
                  key={e.id}
                  onClick={() => {
                    const s = playerMap.get(e.id);
                    if (s) selectSearchPlayer(s);
                  }}
                  className="px-2 py-0.5 rounded-full bg-white border border-slate-300 text-slate-800 hover:border-rose-400 hover:text-rose-700 font-extrabold transition"
                >
                  {e.name}
                </button>
              ))}
            </div>
          )}
          {podium.quarters.length > 0 && (
            <div className="inline-flex flex-wrap items-center gap-1">
              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 border border-slate-300 text-[10px] font-black">
                8강
              </span>
              {podium.quarters.map((e) => (
                <button
                  key={e.id}
                  onClick={() => {
                    const s = playerMap.get(e.id);
                    if (s) selectSearchPlayer(s);
                  }}
                  className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-rose-400 hover:text-rose-700 font-bold transition"
                >
                  {e.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Scrollable Bracket Canvas (1손가락 스크롤 + 2손가락 핀치 줌) */}
      <div
        ref={scrollRef}
        style={{ touchAction: 'pan-x pan-y' }}
        className={`overflow-x-auto overflow-y-auto p-3 md:p-4 bg-slate-50/40 ${
          isFullscreen ? 'flex-1' : 'max-h-[75vh]'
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
                  const colW = getRoundW(rIdx);
                  if (rIdx === finalRoundIdx) {
                    return (
                      <div
                        key="hdr-final"
                        style={{
                          position: 'absolute',
                          left: `${centerFinalX}px`,
                          top: 0,
                          width: `${colW}px`,
                        }}
                        className="h-7 rounded-md bg-amber-500 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1 shadow-sm"
                      >
                        <Trophy className="w-3 h-3" /> {r.roundName}
                      </div>
                    );
                  }
                  const leftX = getMatchX(rIdx, 0);
                  const rightX = getMatchX(rIdx, r.matches.length - 1);
                  const halfCnt = r.matches.length / 2;
                  return (
                    <div key={`hdr-split-${r.roundName}`}>
                      <div
                        style={{
                          position: 'absolute',
                          left: `${leftX}px`,
                          top: 0,
                          width: `${colW}px`,
                        }}
                        className="h-7 rounded-md bg-slate-900 text-white text-[11px] font-black flex items-center justify-center shadow-sm"
                      >
                        {r.roundName} 좌({halfCnt})
                      </div>
                      <div
                        style={{
                          position: 'absolute',
                          left: `${rightX}px`,
                          top: 0,
                          width: `${colW}px`,
                        }}
                        className="h-7 rounded-md bg-slate-900 text-white text-[11px] font-black flex items-center justify-center shadow-sm"
                      >
                        {r.roundName} 우({halfCnt})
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
                      left: `${getColX(rIdx)}px`,
                      top: 0,
                      width: `${getRoundW(rIdx)}px`,
                    }}
                    className="h-7 rounded-md bg-slate-900 text-white text-[11px] font-black flex items-center justify-center shadow-sm"
                  >
                    {r.roundName} ({r.matches.length})
                  </div>
                ))}
                <div
                  style={{
                    position: 'absolute',
                    left: `${champX}px`,
                    top: 0,
                    width: `${CHAMP_W}px`,
                  }}
                  className="h-7 rounded-md bg-amber-500 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1 shadow-sm"
                >
                  <Trophy className="w-3 h-3" /> 최종 우승
                </div>
              </>
            )}

            {/* SVG Connector Lines Layer (일반선 -> 강조선 2패스 렌더링으로 우승/추적 경로가 항상 위로!) */}
            <svg
              width={totalWidth}
              height={totalHeight}
              style={{ position: 'absolute', left: 0, top: 44, pointerEvents: 'none' }}
            >
              {[false, true].map((isHighlightPass) => (
                <g key={isHighlightPass ? 'hl' : 'base'}>
                  {rounds.map((r, rIdx) => {
                    if (rIdx >= rounds.length - 1) return null;
                    const nextMatches = rounds[rIdx + 1].matches;
                    const curW = getRoundW(rIdx);
                    const nextW = getRoundW(rIdx + 1);
                    const nextOff = getRowOffset(rIdx + 1);

                    // 좌우 대칭 모드에서 4강(halfRounds - 1) -> 중앙 결승 연결 전용 처리
                    if (isSplit && rIdx === finalRoundIdx - 1) {
                      const mLeft = r.matches[0];
                      const mRight = r.matches[1];
                      const yLeftC = getMatchCenterY(rIdx, 0);
                      const yRightC = getMatchCenterY(rIdx, 1);
                      const yLeftStart = getWinnerExitY(mLeft, yLeftC, rIdx);
                      const yRightStart = getWinnerExitY(mRight, yRightC, rIdx);
                      const yLeftLose = getLoserExitY(mLeft, yLeftC, rIdx);
                      const yRightLose = getLoserExitY(mRight, yRightC, rIdx);

                      const leftX1 = getMatchX(rIdx, 0) + curW;
                      const leftMid = leftX1 + CONN_W / 2;
                      const leftX2 = centerFinalX;

                      const rightX1 = getMatchX(rIdx, 1);
                      const rightMid = rightX1 - CONN_W / 2;
                      const rightX2 = centerFinalX + nextW;

                      const leftStyle = getLineStyle(mLeft?.winner?.entry?.id || null, mLeft?.matchId);
                      const rightStyle = getLineStyle(mRight?.winner?.entry?.id || null, mRight?.matchId);
                      const leftHl = leftStyle.priority >= 2;
                      const rightHl = rightStyle.priority >= 2;

                      const yFinalTop = finalCenterY - nextOff;
                      const yFinalBot = finalCenterY + nextOff;

                      return (
                        <g key={`conn-semi-final-${isHighlightPass ? 'h' : 'b'}`}>
                          {!isHighlightPass && yLeftLose !== null && (
                            <path
                              d={`M ${leftX1} ${yLeftLose} H ${leftMid} V ${yLeftStart}`}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth={1.5}
                              strokeDasharray="4 3"
                            />
                          )}
                          {!isHighlightPass && yRightLose !== null && (
                            <path
                              d={`M ${rightX1} ${yRightLose} H ${rightMid} V ${yRightStart}`}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth={1.5}
                              strokeDasharray="4 3"
                            />
                          )}
                          {leftHl === isHighlightPass && (
                            <path
                              d={`M ${leftX1} ${yLeftStart} H ${leftMid} V ${yFinalTop} H ${leftX2}`}
                              fill="none"
                              stroke={leftStyle.stroke}
                              strokeWidth={leftStyle.width}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                          {rightHl === isHighlightPass && (
                            <path
                              d={`M ${rightX1} ${yRightStart} H ${rightMid} V ${yFinalBot} H ${rightX2}`}
                              fill="none"
                              stroke={rightStyle.stroke}
                              strokeWidth={rightStyle.width}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                        </g>
                      );
                    }

                    return nextMatches.map((_, nextIdx) => {
                      const mTop = r.matches[nextIdx * 2];
                      const mBot = r.matches[nextIdx * 2 + 1];
                      const isRight = isRightSideMatch(rIdx + 1, nextIdx);

                      const x1 = isRight
                        ? getMatchX(rIdx, nextIdx * 2)
                        : getMatchX(rIdx, nextIdx * 2) + curW;
                      const xMid = isRight ? x1 - CONN_W / 2 : x1 + CONN_W / 2;
                      const x2 = isRight
                        ? getMatchX(rIdx + 1, nextIdx) + nextW
                        : getMatchX(rIdx + 1, nextIdx);

                      const yTopCenter = getMatchCenterY(rIdx, nextIdx * 2);
                      const yBotCenter = getMatchCenterY(rIdx, nextIdx * 2 + 1);
                      const yTopStart = getWinnerExitY(mTop, yTopCenter, rIdx);
                      const yBotStart = getWinnerExitY(mBot, yBotCenter, rIdx);
                      const yTopLose = getLoserExitY(mTop, yTopCenter, rIdx);
                      const yBotLose = getLoserExitY(mBot, yBotCenter, rIdx);
                      const yMid = (yTopCenter + yBotCenter) / 2;

                      const topId = mTop?.winner?.entry?.id || null;
                      const botId = mBot?.winner?.entry?.id || null;
                      const topStyle = getLineStyle(topId, mTop?.matchId);
                      const botStyle = getLineStyle(botId, mBot?.matchId);

                      const topIsHl = topStyle.priority >= 2;
                      const botIsHl = botStyle.priority >= 2;

                      const yNextTop = yMid - nextOff;
                      const yNextBot = yMid + nextOff;

                      return (
                        <g key={`conn-${rIdx}-${nextIdx}-${isHighlightPass ? 'h' : 'b'}`}>
                          {!isHighlightPass && yTopLose !== null && (
                            <path
                              d={`M ${x1} ${yTopLose} H ${xMid} V ${yTopStart}`}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth={1.5}
                              strokeDasharray="4 3"
                            />
                          )}
                          {!isHighlightPass && yBotLose !== null && (
                            <path
                              d={`M ${x1} ${yBotLose} H ${xMid} V ${yBotStart}`}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth={1.5}
                              strokeDasharray="4 3"
                            />
                          )}
                          {topIsHl === isHighlightPass && (
                            <path
                              d={`M ${x1} ${yTopStart} H ${xMid} V ${yNextTop} H ${x2}`}
                              fill="none"
                              stroke={topStyle.stroke}
                              strokeWidth={topStyle.width}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                          {botIsHl === isHighlightPass && (
                            <path
                              d={`M ${x1} ${yBotStart} H ${xMid} V ${yNextBot} H ${x2}`}
                              fill="none"
                              stroke={botStyle.stroke}
                              strokeWidth={botStyle.width}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                        </g>
                      );
                    });
                  })}

                  {/* Final -> Champion connector */}
                  {(() => {
                    const finalMatch = rounds[finalRoundIdx]?.matches[0];
                    const fStyle = getLineStyle(championId);
                    const fIsHl = fStyle.priority >= 2;
                    const finalW = getRoundW(finalRoundIdx);
                    const finalH = getRoundH(finalRoundIdx);

                    if (isSplit) {
                      const cx = centerFinalX + finalW / 2;
                      const yFrom = finalCenterY - finalH / 2;
                      const yTo = champTopY - 44 + CHAMP_H;
                      return (
                        <g>
                          {fIsHl === isHighlightPass && (
                            <path
                              d={`M ${cx} ${yFrom} V ${yTo}`}
                              fill="none"
                              stroke={fStyle.stroke}
                              strokeWidth={fStyle.width}
                              strokeLinecap="round"
                            />
                          )}
                        </g>
                      );
                    }

                    const fExitY = getWinnerExitY(finalMatch, finalCenterY, finalRoundIdx);
                    const fLoseY = getLoserExitY(finalMatch, finalCenterY, finalRoundIdx);
                    const fx1 = getColX(finalRoundIdx) + finalW;
                    const fxMid = fx1 + CONN_W / 2;
                    return (
                      <g>
                        {!isHighlightPass && fLoseY !== null && (
                          <path
                            d={`M ${fx1} ${fLoseY} H ${fxMid} V ${fExitY}`}
                            fill="none"
                            stroke="#94a3b8"
                            strokeWidth={1.5}
                            strokeDasharray="4 3"
                          />
                        )}
                        {fIsHl === isHighlightPass && (
                          <path
                            d={`M ${fx1} ${fExitY} H ${fxMid} V ${finalCenterY} H ${champX}`}
                            fill="none"
                            stroke={fStyle.stroke}
                            strokeWidth={fStyle.width}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                      </g>
                    );
                  })()}
                </g>
              ))}
            </svg>

            {/* 외곽 입상 배지 컬럼 (단방향: 좌측 / 좌우 대칭: 좌·우 양쪽 외곽!) */}
            {rounds[0]?.matches.map((m, mIdx) => {
              const cy = getMatchCenterY(0, mIdx);
              const off0 = getRowOffset(0);
              const onRightEdge = isRightSideMatch(0, mIdx);
              return [
                { slot: m.slot1, y: 44 + cy - off0 },
                { slot: m.slot2, y: 44 + cy + off0 },
              ].map(({ slot, y }, sIdx) => {
                const entryId = slot.entry?.id;
                if (!entryId) return null;
                const rank = placementMap.get(entryId);
                if (!rank) return null;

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

                const rankTitle =
                  rank === '우승' || rank === '준우승' || rank === '4강'
                    ? rank
                    : `${rank} 탈락`;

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
                      top: `${y - 10}px`,
                      width: `${BADGE_COL_W - 6}px`,
                      height: '20px',
                    }}
                    className={`rounded text-[10px] font-black flex items-center justify-center transition hover:scale-105 ${badgeStyle}`}
                    title={`${slot.entry!.name} (${rankTitle}) — 클릭하여 전체 경로 추적`}
                  >
                    {rank}
                  </button>
                );
              });
            })}

            {/* Match Cards Layer (A안 슬림 1라운드 + B안 초슬림 2라운드~결승) */}
            {rounds.map((r, rIdx) => {
              const cardW = getRoundW(rIdx);
              const cardH = getRoundH(rIdx);
              const showSubline = rIdx === 0 || cardStyle === 'uniform';
              return r.matches.map((m, mIdx) => {
                const cy = getMatchCenterY(rIdx, mIdx);
                const top = 44 + cy - cardH / 2;
                const left = getMatchX(rIdx, mIdx);
                const isByeMatch = m.slot1.isBye || m.slot2.isBye;
                const canInput = !isByeMatch && Boolean(m.slot1.entry && m.slot2.entry);
                const winnerId = m.winner?.entry?.id || null;
                const isTrackedCard = Boolean(
                  activeTrackId &&
                    (m.slot1.entry?.id === activeTrackId || m.slot2.entry?.id === activeTrackId)
                );
                const isChampCard = Boolean(championId && winnerId === championId);

                return (
                  <div
                    key={m.matchId}
                    onClick={() => canInput && onSelectMatch(m)}
                    style={{
                      position: 'absolute',
                      left: `${left}px`,
                      top: `${top}px`,
                      width: `${cardW}px`,
                      height: `${cardH}px`,
                    }}
                    className={`rounded-[3px] border bg-white shadow-xs flex flex-col justify-between overflow-hidden transition ${
                      canInput ? 'cursor-pointer hover:shadow-md' : ''
                    } ${
                      isTrackedCard
                        ? 'border-rose-500 ring-2 ring-rose-200'
                        : isChampCard
                        ? 'border-amber-500 ring-1 ring-amber-200'
                        : 'border-slate-300'
                    }`}
                  >
                    {[
                      { slot: m.slot1, isWin: Boolean(m.isCoChampion) || m.winner === m.slot1, score: m.score?.s1 },
                      { slot: m.slot2, isWin: Boolean(m.isCoChampion) || m.winner === m.slot2, score: m.score?.s2 },
                    ].map((row, idx) => {
                      const entryId = row.slot.entry?.id || null;
                      const isLost = Boolean(m.winner) && !row.isWin && !row.slot.isBye;
                      const isTrackedRow = Boolean(activeTrackId && entryId === activeTrackId);
                      const isOpponentOfTracked = Boolean(
                        isTrackedCard && !isTrackedRow && !row.slot.isBye && row.slot.entry
                      );
                      const rank = entryId ? placementMap.get(entryId) : undefined;
                      const isChampWin = rank === '우승' && row.isWin;
                      const isRunnerUpWin = rank === '준우승' && row.isWin;
                      const isSemiWin = rank === '4강' && row.isWin;

                      return (
                        <div
                          key={idx}
                          onMouseEnter={() => entryId && setHoveredEntryId(entryId)}
                          onMouseLeave={() => setHoveredEntryId(null)}
                          title={
                            row.slot.entry
                              ? `${row.slot.entry.name} ${row.slot.entry.grade} (${row.slot.entry.club}) · ${row.slot.label}`
                              : row.slot.label
                          }
                          className={`px-1.5 flex-1 flex items-center justify-between gap-1 border-l-[3px] transition ${
                            idx === 0 ? 'border-b border-b-slate-300' : ''
                          } ${
                            isTrackedRow
                              ? 'bg-pink-100 border-l-pink-600'
                              : isOpponentOfTracked
                              ? 'bg-purple-100/80 border-l-purple-600'
                              : isChampWin
                              ? 'bg-amber-100/95 border-l-red-600'
                              : isRunnerUpWin
                              ? 'bg-blue-100/90 border-l-blue-600'
                              : isSemiWin
                              ? 'bg-emerald-100/85 border-l-emerald-600'
                              : row.isWin
                              ? 'bg-orange-50/95 border-l-orange-500'
                              : isLost
                              ? 'bg-slate-200/75 border-l-transparent'
                              : row.slot.isBye
                              ? 'bg-slate-50 border-l-transparent'
                              : 'bg-white border-l-transparent'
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
                            {/* B안(초슬림): 1라운드만 표시 / A안(동호회 포함): 모든 라운드 표시 */}
                            {showSubline && row.slot.entry && eventType === 'singles' && (
                              <div
                                className={`text-[9.5px] font-semibold truncate leading-tight ${
                                  isOpponentOfTracked
                                    ? 'text-purple-600'
                                    : isLost
                                    ? 'text-slate-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                {row.slot.entry.club}
                              </div>
                            )}
                            {showSubline &&
                              row.slot.entry &&
                              eventType === 'team' &&
                              row.slot.entry.roster &&
                              row.slot.entry.roster.length > 0 && (
                                <div
                                  className={`text-[9.5px] font-semibold truncate leading-tight ${
                                    isOpponentOfTracked
                                      ? 'text-purple-600'
                                      : isLost
                                      ? 'text-slate-600'
                                      : 'text-slate-500'
                                  }`}
                                  title={row.slot.entry.roster
                                    .map((r) => `${r.name}${r.grade ? `(${r.grade})` : ''}`)
                                    .join(' · ')}
                                >
                                  {row.slot.entry.roster
                                    .map((r) => {
                                      const g = r.grade
                                        ? r.grade
                                            .replace('선수부', 'S')
                                            .replace('희망부', '희')
                                            .replace('부', '')
                                        : '';
                                      return `${r.name}${g}`;
                                    })
                                    .join('·')}
                                </div>
                              )}
                          </div>
                          <span
                            className={`text-[11px] font-black shrink-0 min-w-[14px] text-right ${
                              isTrackedRow
                                ? 'text-pink-700'
                                : isOpponentOfTracked
                                ? 'text-purple-700'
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
                    })}
                  </div>
                );
              });
            })}

            {/* 최종 입상 박스 (우승 / 준우승 / 공동 3등 · 공동우승 지원!) */}
            <div
              style={{
                position: 'absolute',
                left: `${champX}px`,
                top: `${champTopY}px`,
                width: `${CHAMP_W}px`,
                height: `${CHAMP_H}px`,
              }}
              className={`rounded-md border-2 flex flex-col justify-center px-2.5 py-1.5 shadow-sm overflow-hidden ${
                podium.champion || podium.semis.length > 0
                  ? 'bg-gradient-to-br from-amber-50 via-yellow-50 to-amber-100 border-amber-500 text-slate-900'
                  : 'bg-white border-dashed border-slate-300 text-slate-400'
              }`}
            >
              {podium.champion || podium.semis.length > 0 ? (
                <div className="space-y-1 text-[11px] leading-tight">
                  {/* 우승 / 공동우승 */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-black shrink-0">
                      {podium.coChampions?.length === 2 ? '🏆 공동우승' : '🏆 우승'}
                    </span>
                    <span className="font-black text-slate-900 truncate">
                      {podium.coChampions?.length === 2
                        ? `${podium.coChampions[0].name} · ${podium.coChampions[1].name}`
                        : podium.champion
                        ? `${podium.champion.name} ${podium.champion.grade}`
                        : '대기 중'}
                    </span>
                  </div>

                  {/* 준우승 (단독 우승 시에만 표시) */}
                  {!(podium.coChampions?.length === 2) && (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-black shrink-0">
                        🥈 준우승
                      </span>
                      <span className="font-extrabold text-slate-800 truncate">
                        {podium.runnerUp
                          ? `${podium.runnerUp.name} ${podium.runnerUp.grade}`
                          : '대기 중'}
                      </span>
                    </div>
                  )}

                  {/* 공동 3등 (4강 진출 2명) */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black shrink-0">
                      🥉 공동 3등
                    </span>
                    <span className="font-bold text-slate-700 truncate">
                      {podium.semis.length > 0
                        ? podium.semis.map((e) => e.name).join(' · ')
                        : '대기 중'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center">
                  <Trophy className="w-4 h-4 mb-1 text-slate-300" />
                  <div className="text-[11px] font-bold">우승 · 준우승 · 공동 3등</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
