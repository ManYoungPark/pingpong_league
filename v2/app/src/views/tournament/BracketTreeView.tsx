import { useEffect, useMemo, useRef, useState } from 'react';
import { Trophy, ZoomIn, ZoomOut, Dices, Search, X, Maximize2, Minimize2 } from 'lucide-react';
import type { BracketMatch, BracketSlot, RawEntry } from '../../core/tournamentEngine';

interface BracketRound {
  roundName: string;
  matches: BracketMatch[];
}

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

const CARD_W = 216;
const CARD_H = 74;
const UNIT_H = 92; // Round 0 vertical pitch per match
const CONN_W = 34;
const BADGE_COL_W = 60; // 좌측 입상 배지(우승/준우승/4강/8강) 전용 여백

type PlacementRank = '우승' | '준우승' | '4강' | '8강';

export function BracketTreeView({
  rounds,
  champion,
  eventType,
  onSelectMatch,
  onSimulateBracket,
}: BracketTreeViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const r1Count = rounds[0]?.matches.length || 0;
  const computeDefaultZoom = () => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile) return r1Count >= 64 ? 0.55 : 0.65;
    return r1Count >= 64 ? 0.75 : r1Count >= 32 ? 0.85 : 1;
  };
  const [zoom, setZoom] = useState<number>(computeDefaultZoom);
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hoveredEntryId, setHoveredEntryId] = useState<string | null>(null);
  const [pinnedEntryId, setPinnedEntryId] = useState<string | null>(null);
  const [treeSearch, setTreeSearch] = useState<string>('');

  const activeTrackId = hoveredEntryId || pinnedEntryId;

  useEffect(() => {
    setZoom(computeDefaultZoom());
    setPinnedEntryId(null);
    setTreeSearch('');
  }, [r1Count, rounds[0]?.matches[0]?.slot1?.entry?.id]);

  // 모바일 두 손가락 핀치 줌 (사진 앱처럼 손가락 중심 기준으로 부드럽게 확대/축소)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let pinch: {
      startDist: number;
      startZoom: number;
      contentX: number;
      contentY: number;
    } | null = null;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const rect = el.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        const curZoom = zoomRef.current;
        pinch = {
          startDist: Math.max(10, getTouchDist(t1, t2)),
          startZoom: curZoom,
          contentX: (el.scrollLeft + midX) / curZoom,
          contentY: (el.scrollTop + midY) / curZoom,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = getTouchDist(t1, t2);
        const rawZoom = pinch.startZoom * (dist / pinch.startDist);
        const nextZoom = Math.min(1.5, Math.max(0.35, Math.round(rawZoom * 100) / 100));

        const rect = el.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        const cx = pinch.contentX;
        const cy = pinch.contentY;

        zoomRef.current = nextZoom;
        setZoom(nextZoom);

        requestAnimationFrame(() => {
          el.scrollLeft = Math.max(0, cx * nextZoom - midX);
          el.scrollTop = Math.max(0, cy * nextZoom - midY);
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinch = null;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isFullscreen]);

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

  // 최종 입상(우승 / 준우승 / 4강 / 8강) 자동 집계
  const { placementMap, podium } = useMemo(() => {
    const map = new Map<string, PlacementRank>();
    const pod: {
      champion: RawEntry | null;
      runnerUp: RawEntry | null;
      semis: RawEntry[];
      quarters: RawEntry[];
    } = { champion: null, runnerUp: null, semis: [], quarters: [] };

    const L = rounds.length;
    if (L === 0) return { placementMap: map, podium: pod };

    // 결승 -> 우승 / 준우승
    const finalMatch = rounds[L - 1]?.matches[0];
    if (finalMatch?.winner?.entry) {
      pod.champion = finalMatch.winner.entry;
      map.set(finalMatch.winner.entry.id, '우승');
      const loser = finalMatch.winner === finalMatch.slot1 ? finalMatch.slot2 : finalMatch.slot1;
      if (loser?.entry) {
        pod.runnerUp = loser.entry;
        map.set(loser.entry.id, '준우승');
      }
    }

    // 4강 탈락자 -> 4강 (공동 3위)
    if (L >= 2) {
      rounds[L - 2].matches.forEach((m) => {
        if (!m.winner) return;
        const loser = m.winner === m.slot1 ? m.slot2 : m.slot1;
        if (loser?.entry && !map.has(loser.entry.id)) {
          pod.semis.push(loser.entry);
          map.set(loser.entry.id, '4강');
        }
      });
    }

    // 8강 탈락자 -> 8강
    if (L >= 3) {
      rounds[L - 3].matches.forEach((m) => {
        if (!m.winner) return;
        const loser = m.winner === m.slot1 ? m.slot2 : m.slot1;
        if (loser?.entry && !map.has(loser.entry.id)) {
          pod.quarters.push(loser.entry);
          map.set(loser.entry.id, '8강');
        }
      });
    }

    return { placementMap: map, podium: pod };
  }, [rounds]);

  if (!rounds.length) return null;

  const championId = champion?.entry?.id || null;
  const firstRoundCount = rounds[0].matches.length;
  const totalHeight = firstRoundCount * UNIT_H;
  const totalWidth = BADGE_COL_W + rounds.length * (CARD_W + CONN_W) + 210; // extra space for Champion box

  const getMatchCenterY = (rIdx: number, mIdx: number) =>
    (mIdx + 0.5) * Math.pow(2, rIdx) * UNIT_H;

  // 승자가 위쪽 슬롯이면 상단 행(-18px), 아래쪽 슬롯이면 하단 행(+18px)에서 선이 출발하도록 계산
  const getWinnerExitY = (m: BracketMatch | undefined, centerY: number) => {
    if (!m?.winner) return centerY;
    if (m.winner === m.slot1) return centerY - 18;
    if (m.winner === m.slot2) return centerY + 18;
    return centerY;
  };

  const getLoserExitY = (m: BracketMatch | undefined, centerY: number) => {
    if (!m?.winner) return null;
    if (m.winner === m.slot1) return centerY + 18;
    if (m.winner === m.slot2) return centerY - 18;
    return null;
  };

  // 선 색상 규칙: 4강 이상(우승=빨강, 준우승=파랑, 4강=초록) 전용 색, 일반 승자=주황 실선, 탈락=회색 점선
  const getLineStyle = (winnerId: string | null, matchId?: string) => {
    if (activeTrackId && winnerId === activeTrackId) {
      return { stroke: '#db2777', width: 3.8, priority: 5 };
    }
    if (activeTrackId && matchId && trackedOpponentMatchIds.has(matchId)) {
      return { stroke: '#9333ea', width: 2.8, priority: 4 };
    }
    const rank = winnerId ? placementMap.get(winnerId) : undefined;
    if (rank === '우승') {
      return { stroke: '#dc2626', width: 3.6, priority: 4 };
    }
    if (rank === '준우승') {
      return { stroke: '#2563eb', width: 3.1, priority: 3 };
    }
    if (rank === '4강') {
      return { stroke: '#059669', width: 2.7, priority: 2 };
    }
    if (winnerId) {
      return { stroke: '#ea580c', width: 2.1, priority: 1 };
    }
    return { stroke: '#cbd5e1', width: 1.4, priority: 0 };
  };

  const getColX = (rIdx: number) => BADGE_COL_W + rIdx * (CARD_W + CONN_W);

  const finalRoundIdx = rounds.length - 1;
  const finalCenterY = getMatchCenterY(finalRoundIdx, 0);
  const champX = getColX(rounds.length);

  const scrollToMatch = (rIdx: number, mIdx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const cy = getMatchCenterY(rIdx, mIdx);
    const targetLeft = Math.max(0, getColX(rIdx) * zoom - 80);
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
    const targetLeft = Math.max(0, getColX(colIdx) * zoom - 24);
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
          {podium.champion && (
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
                4강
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
            {rounds.map((r, rIdx) => (
              <div
                key={`hdr-${r.roundName}`}
                style={{
                  position: 'absolute',
                  left: `${getColX(rIdx)}px`,
                  top: 0,
                  width: `${CARD_W}px`,
                }}
                className="h-8 rounded-lg bg-slate-900 text-white text-xs font-black flex items-center justify-center shadow-sm"
              >
                {r.roundName} ({r.matches.length}경기)
              </div>
            ))}
            <div
              style={{
                position: 'absolute',
                left: `${champX}px`,
                top: 0,
                width: '190px',
              }}
              className="h-8 rounded-lg bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1 shadow-sm"
            >
              <Trophy className="w-3.5 h-3.5" /> 최종 우승
            </div>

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
                    const x1 = getColX(rIdx) + CARD_W;
                    const xMid = x1 + CONN_W / 2;
                    const x2 = getColX(rIdx + 1);
                    const nextMatches = rounds[rIdx + 1].matches;

                    return nextMatches.map((_, nextIdx) => {
                      const mTop = r.matches[nextIdx * 2];
                      const mBot = r.matches[nextIdx * 2 + 1];
                      const yTopCenter = getMatchCenterY(rIdx, nextIdx * 2);
                      const yBotCenter = getMatchCenterY(rIdx, nextIdx * 2 + 1);
                      const yTopStart = getWinnerExitY(mTop, yTopCenter);
                      const yBotStart = getWinnerExitY(mBot, yBotCenter);
                      const yTopLose = getLoserExitY(mTop, yTopCenter);
                      const yBotLose = getLoserExitY(mBot, yBotCenter);
                      const yMid = (yTopCenter + yBotCenter) / 2;

                      const topId = mTop?.winner?.entry?.id || null;
                      const botId = mBot?.winner?.entry?.id || null;
                      const topStyle = getLineStyle(topId, mTop?.matchId);
                      const botStyle = getLineStyle(botId, mBot?.matchId);

                      const topIsHl = topStyle.priority >= 2;
                      const botIsHl = botStyle.priority >= 2;

                      // 다음 라운드 카드의 상단 슬롯(-18) / 하단 슬롯(+18)으로 정확히 연결
                      const yNextTop = yMid - 18;
                      const yNextBot = yMid + 18;

                      return (
                        <g key={`conn-${rIdx}-${nextIdx}-${isHighlightPass ? 'h' : 'b'}`}>
                          {/* 탈락자 점선 (승자 선과 동일한 단일 수직 레일 xMid에 정렬!) */}
                          {!isHighlightPass && yTopLose !== null && (
                            <path
                              d={`M ${x1} ${yTopLose} H ${xMid} V ${yTopStart}`}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth={1.6}
                              strokeDasharray="4 3"
                            />
                          )}
                          {!isHighlightPass && yBotLose !== null && (
                            <path
                              d={`M ${x1} ${yBotLose} H ${xMid} V ${yBotStart}`}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth={1.6}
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

                  {/* Final -> Champion connector (우승 실선 + 준우승 점선 단일 레일 fxMid 정렬) */}
                  {(() => {
                    const finalMatch = rounds[finalRoundIdx]?.matches[0];
                    const fExitY = getWinnerExitY(finalMatch, finalCenterY);
                    const fLoseY = getLoserExitY(finalMatch, finalCenterY);
                    const fStyle = getLineStyle(championId);
                    const fIsHl = fStyle.priority >= 2;
                    const fx1 = getColX(finalRoundIdx) + CARD_W;
                    const fxMid = fx1 + CONN_W / 2;
                    return (
                      <g>
                        {!isHighlightPass && fLoseY !== null && (
                          <path
                            d={`M ${fx1} ${fLoseY} H ${fxMid} V ${fExitY}`}
                            fill="none"
                            stroke="#94a3b8"
                            strokeWidth={1.6}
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

            {/* 좌측 입상 배지 컬럼 (1라운드 선수 옆에 우승/준우승/4강/8강 배지 표시) */}
            {rounds[0]?.matches.map((m, mIdx) => {
              const cy = getMatchCenterY(0, mIdx);
              return [
                { slot: m.slot1, y: 44 + cy - 18 },
                { slot: m.slot2, y: 44 + cy + 18 },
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
                    : 'bg-slate-200 text-slate-700 border border-slate-300';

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
                      left: '0px',
                      top: `${y - 11}px`,
                      width: `${BADGE_COL_W - 8}px`,
                      height: '22px',
                    }}
                    className={`rounded-md text-[11px] font-black flex items-center justify-center transition hover:scale-105 ${badgeStyle}`}
                    title={`${slot.entry!.name} (${rank}) — 클릭하여 전체 경로 추적`}
                  >
                    {rank}
                  </button>
                );
              });
            })}

            {/* Match Cards Layer */}
            {rounds.map((r, rIdx) =>
              r.matches.map((m, mIdx) => {
                const cy = getMatchCenterY(rIdx, mIdx);
                const top = 44 + cy - CARD_H / 2;
                const left = getColX(rIdx);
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
                      width: `${CARD_W}px`,
                      height: `${CARD_H}px`,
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
                      { slot: m.slot1, isWin: m.winner === m.slot1, score: m.score?.s1 },
                      { slot: m.slot2, isWin: m.winner === m.slot2, score: m.score?.s2 },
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
                          className={`px-2.5 flex-1 flex items-center justify-between gap-1.5 border-l-4 transition ${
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
                              className={`text-xs truncate ${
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
                                ? 'BYE (부전승)'
                                : row.slot.entry
                                ? `${isChampWin ? '👑 ' : isOpponentOfTracked ? '⚔️ ' : ''}${row.slot.entry.name} ${row.slot.entry.grade}`
                                : row.slot.label}
                            </div>
                            {row.slot.entry && eventType === 'singles' && (
                              <div
                                className={`text-[10px] font-semibold truncate leading-tight ${
                                  isOpponentOfTracked
                                    ? 'text-purple-600'
                                    : isLost
                                    ? 'text-slate-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                {row.slot.label} · {row.slot.entry.club}
                              </div>
                            )}
                          </div>
                          <span
                            className={`text-xs font-black shrink-0 min-w-[18px] text-right ${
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
                            {row.score !== undefined ? row.score : isByeMatch && row.isWin ? '승' : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })
            )}

            {/* Champion Box */}
            <div
              style={{
                position: 'absolute',
                left: `${champX}px`,
                top: `${44 + finalCenterY - 40}px`,
                width: '190px',
                height: '80px',
              }}
              className={`rounded-[3px] border-2 flex flex-col items-center justify-center p-2.5 text-center shadow-sm ${
                champion?.entry
                  ? 'bg-gradient-to-br from-amber-400 to-yellow-300 border-amber-500 text-slate-950'
                  : 'bg-white border-dashed border-slate-300 text-slate-400'
              }`}
            >
              <Trophy
                className={`w-5 h-5 mb-1 ${champion?.entry ? 'text-amber-800' : 'text-slate-300'}`}
              />
              {champion?.entry ? (
                <>
                  <div className="text-sm font-black truncate w-full">
                    {champion.entry.name} {champion.entry.grade}
                  </div>
                  <div className="text-[11px] font-bold truncate w-full opacity-80">
                    {champion.entry.club}
                  </div>
                </>
              ) : (
                <div className="text-xs font-bold">우승자 대기 중</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
