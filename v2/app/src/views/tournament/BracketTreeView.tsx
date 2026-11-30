import { useEffect, useRef, useState } from 'react';
import { Trophy, ZoomIn, ZoomOut, Dices } from 'lucide-react';
import type { BracketMatch, BracketSlot } from '../../core/tournamentEngine';

interface BracketRound {
  roundName: string;
  matches: BracketMatch[];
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

export function BracketTreeView({
  rounds,
  champion,
  eventType,
  onSelectMatch,
  onSimulateBracket,
}: BracketTreeViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const r1Count = rounds[0]?.matches.length || 0;
  const defaultZoom = r1Count >= 64 ? 0.75 : r1Count >= 32 ? 0.85 : 1;
  const [zoom, setZoom] = useState<number>(defaultZoom);

  useEffect(() => {
    setZoom(r1Count >= 64 ? 0.75 : r1Count >= 32 ? 0.85 : 1);
  }, [r1Count]);

  if (!rounds.length) return null;

  const firstRoundCount = rounds[0].matches.length;
  const totalHeight = firstRoundCount * UNIT_H;
  const totalWidth = rounds.length * (CARD_W + CONN_W) + 210; // extra space for Champion box

  const getMatchCenterY = (rIdx: number, mIdx: number) =>
    (mIdx + 0.5) * Math.pow(2, rIdx) * UNIT_H;

  const getColX = (rIdx: number) => rIdx * (CARD_W + CONN_W);

  const finalRoundIdx = rounds.length - 1;
  const finalCenterY = getMatchCenterY(finalRoundIdx, 0);
  const champX = getColX(rounds.length);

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
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-extrabold text-slate-600 mr-1">빠른 이동:</span>
          {rounds.map((r, idx) => (
            <button
              key={`jump-${r.roundName}`}
              onClick={() => scrollToRound(idx, idx >= rounds.length - 2)}
              className="h-7 px-2.5 rounded-full bg-white border border-slate-300 hover:border-blue-500 hover:text-blue-700 text-[11px] font-black text-slate-700 transition"
            >
              {r.roundName}
            </button>
          ))}
          <button
            onClick={() => scrollToRound(rounds.length, true)}
            className="h-7 px-2.5 rounded-full bg-amber-100 border border-amber-300 hover:bg-amber-200 text-[11px] font-black text-amber-900 transition"
          >
            🏆 우승
          </button>
        </div>

        <div className="flex items-center gap-2">
          {onSimulateBracket && (
            <button
              onClick={() => {
                onSimulateBracket();
                setTimeout(() => scrollToRound(Math.max(0, rounds.length - 2), true), 120);
              }}
              className="h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1 shadow-sm transition"
              title="본선 전체를 랜덤 점수로 우승자까지 한 번에 시뮬레이션합니다"
            >
              <Dices className="w-3.5 h-3.5" /> 본선 랜덤 완성
            </button>
          )}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}
              className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-100"
              title="축소"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-black text-slate-700 w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(1.15, +(z + 0.1).toFixed(2)))}
              className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-100"
              title="확대"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Bracket Canvas */}
      <div ref={scrollRef} className="overflow-x-auto overflow-y-auto max-h-[75vh] p-4 bg-slate-50/40">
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

            {/* SVG Connector Lines Layer */}
            <svg
              width={totalWidth}
              height={totalHeight}
              style={{ position: 'absolute', left: 0, top: 44, pointerEvents: 'none' }}
            >
              {rounds.map((r, rIdx) => {
                if (rIdx >= rounds.length - 1) return null;
                const x1 = getColX(rIdx) + CARD_W;
                const xMid = x1 + CONN_W / 2;
                const x2 = getColX(rIdx + 1);
                const nextMatches = rounds[rIdx + 1].matches;

                return nextMatches.map((_, nextIdx) => {
                  const mTop = r.matches[nextIdx * 2];
                  const mBot = r.matches[nextIdx * 2 + 1];
                  const yTop = getMatchCenterY(rIdx, nextIdx * 2);
                  const yBot = getMatchCenterY(rIdx, nextIdx * 2 + 1);
                  const yMid = (yTop + yBot) / 2;

                  const topDone = Boolean(mTop?.winner);
                  const botDone = Boolean(mBot?.winner);

                  return (
                    <g key={`conn-${rIdx}-${nextIdx}`}>
                      {/* Top feeder arm */}
                      <path
                        d={`M ${x1} ${yTop} H ${xMid} V ${yMid}`}
                        fill="none"
                        stroke={topDone ? '#2563eb' : '#cbd5e1'}
                        strokeWidth={topDone ? 2.2 : 1.5}
                      />
                      {/* Bottom feeder arm */}
                      <path
                        d={`M ${x1} ${yBot} H ${xMid} V ${yMid}`}
                        fill="none"
                        stroke={botDone ? '#2563eb' : '#cbd5e1'}
                        strokeWidth={botDone ? 2.2 : 1.5}
                      />
                      {/* Output arm to next round */}
                      <line
                        x1={xMid}
                        y1={yMid}
                        x2={x2}
                        y2={yMid}
                        stroke={topDone || botDone ? '#2563eb' : '#cbd5e1'}
                        strokeWidth={topDone || botDone ? 2.2 : 1.5}
                      />
                    </g>
                  );
                });
              })}

              {/* Final -> Champion connector */}
              <line
                x1={getColX(finalRoundIdx) + CARD_W}
                y1={finalCenterY}
                x2={champX}
                y2={finalCenterY}
                stroke={champion?.entry ? '#d97706' : '#cbd5e1'}
                strokeWidth={champion?.entry ? 2.8 : 1.5}
              />
            </svg>

            {/* Match Cards Layer */}
            {rounds.map((r, rIdx) =>
              r.matches.map((m, mIdx) => {
                const cy = getMatchCenterY(rIdx, mIdx);
                const top = 44 + cy - CARD_H / 2;
                const left = getColX(rIdx);
                const isByeMatch = m.slot1.isBye || m.slot2.isBye;
                const canInput = !isByeMatch && Boolean(m.slot1.entry && m.slot2.entry);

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
                    className={`rounded-xl border-2 bg-white shadow-sm flex flex-col justify-between overflow-hidden transition ${
                      canInput ? 'cursor-pointer hover:border-blue-500 hover:shadow-md' : ''
                    } ${
                      m.winner
                        ? 'border-emerald-400'
                        : isByeMatch
                        ? 'border-slate-200 bg-slate-50'
                        : 'border-slate-200'
                    }`}
                  >
                    {[
                      { slot: m.slot1, isWin: m.winner === m.slot1, score: m.score?.s1 },
                      { slot: m.slot2, isWin: m.winner === m.slot2, score: m.score?.s2 },
                    ].map((row, idx) => (
                      <div
                        key={idx}
                        className={`px-2.5 h-[35px] flex items-center justify-between gap-1.5 ${
                          idx === 0 ? 'border-b border-slate-100' : ''
                        } ${row.isWin ? 'bg-blue-50/90' : ''}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-black truncate ${
                              row.slot.isBye
                                ? 'text-slate-400 italic'
                                : row.isWin
                                ? 'text-blue-800'
                                : row.slot.entry
                                ? 'text-slate-900'
                                : 'text-slate-400'
                            }`}
                          >
                            {row.slot.isBye
                              ? 'BYE (부전승)'
                              : row.slot.entry
                              ? `${row.slot.entry.name} ${row.slot.entry.grade}`
                              : row.slot.label}
                          </div>
                          {row.slot.entry && eventType === 'singles' && (
                            <div className="text-[10px] font-semibold text-slate-400 truncate leading-tight">
                              {row.slot.label} · {row.slot.entry.club}
                            </div>
                          )}
                        </div>
                        <span
                          className={`text-xs font-black shrink-0 min-w-[18px] text-right ${
                            row.isWin ? 'text-blue-700' : 'text-slate-400'
                          }`}
                        >
                          {row.score !== undefined ? row.score : isByeMatch && row.isWin ? '승' : ''}
                        </span>
                      </div>
                    ))}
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
              className={`rounded-2xl border-2 flex flex-col items-center justify-center p-2.5 text-center shadow-sm ${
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
