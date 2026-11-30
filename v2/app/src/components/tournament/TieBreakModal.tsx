// v2/app/src/components/tournament/TieBreakModal.tsx
// 예선 동률 판정 근거(H2H / DIFF / SF / TIE) 상세 보기 & 완전 동률 시 수동 순위 확정 모달
// 기존 index.html의 buildExplainDOM + openInfoPortal + openRankPortal 완벽 이식 (오픈대회·동호회 공용)

import { X, Info, Scale, RotateCcw, Check } from 'lucide-react';
import type { GroupStanding, TieBreakReason } from '../../core/tournamentEngine';

export interface TieBreakModalTarget {
  groupNo: number;
  standing: GroupStanding;
  manualRanks?: Record<string, number>;
}

interface TieBreakModalProps {
  target: TieBreakModalTarget | null;
  canEditManualRank?: boolean;
  onSelectManualRank?: (groupNo: number, entryId: string, rank: number | null) => void;
  onClose: () => void;
}

const RULE_META: Record<TieBreakReason, { label: string; cls: string }> = {
  H2H: { label: '승자승 (H2H)', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  DIFF: { label: '세트득실 (DIFF)', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  SF: { label: '다득점 (SF)', cls: 'bg-violet-100 text-violet-800 border-violet-200' },
  TIE: { label: '완전 동률 (TIE)', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
};

export function TieBreakModal({
  target,
  canEditManualRank = false,
  onSelectManualRank,
  onClose,
}: TieBreakModalProps) {
  if (!target) return null;

  const { groupNo, standing, manualRanks = {} } = target;
  const exp = standing.explain;
  const isTie = Boolean(standing.isTie && standing.tieMembers && standing.tieBaseRank);
  const tieMembers = standing.tieMembers || [];
  const baseRank = standing.tieBaseRank || standing.rank || 1;

  // 같은 동률 그룹에서 이미 사용 중인 수동 순위 맵 (rank -> ownerName)
  const usedRankOwner = new Map<number, string>();
  if (isTie) {
    tieMembers.forEach((m) => {
      const r = manualRanks[m.id];
      if (typeof r === 'number') usedRankOwner.set(r, m.name);
    });
  }
  const myManualRank = manualRanks[standing.entry.id];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isTie ? (
              <Scale className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-sky-400 shrink-0" />
            )}
            <h3 className="text-sm font-black truncate">
              {isTie
                ? `${groupNo}조 순위 확정 · ${standing.entry.name} (동률 ${tieMembers.length}명)`
                : `${groupNo}조 순위 산정 근거 · ${standing.entry.name}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 본문 */}
        <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
          {/* 1. 기본 전적 요약 */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <div className="flex items-center gap-1.5">
              <span className="font-black text-slate-900 text-sm">{standing.entry.name}</span>
              {standing.entry.grade && (
                <span className="text-[11px] font-extrabold text-blue-600">
                  {standing.entry.grade}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-black text-[11px]">
                {standing.rankLabel || (standing.rank ? `${standing.rank}위` : '-')}
                {standing.isManualRank ? ' (수동)' : ''}
              </span>
            </div>
            <span className="text-[11px] font-bold text-slate-600">
              {exp?.recordText || `${standing.wins}승 ${standing.losses}패`}
            </span>
          </div>

          {/* 2. Decision 카드 */}
          {exp?.decision ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-blue-900">
                  순위 결정 사유 (Decision)
                </span>
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                    RULE_META[exp.decision.rule].cls
                  }`}
                >
                  {RULE_META[exp.decision.rule].label}
                </span>
              </div>
              <p className="text-xs font-bold text-slate-800 whitespace-pre-wrap leading-relaxed">
                {exp.decision.text}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600 font-bold">
              {exp?.summary || '단독 순위 (동률 없음)'}
            </div>
          )}

          {/* 3. 단계별 타이브레이크 과정 (동률자 간 전적) */}
          {exp && exp.rounds.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-[11px] font-black text-slate-700">
                단계별 타이브레이크 과정 (동률자 간 전적)
              </div>

              {exp.rounds.map((rd, idx) => {
                const ruleMeta = RULE_META[rd.rule];
                return (
                  <div
                    key={`rd-${idx}`}
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-black text-slate-900">
                        {idx + 1}단계: {rd.members.length}명 동률 (
                        {rd.members.map((m) => m.name).join(', ')})
                      </span>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${ruleMeta.cls}`}
                      >
                        {ruleMeta.label}
                      </span>
                    </div>

                    <p className="text-[11px] font-bold text-slate-600 whitespace-pre-wrap">
                      {rd.note}
                    </p>

                    {/* 동률자 간 미니 테이블 */}
                    {rd.table.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-600 border-b border-slate-200">
                              <th className="py-1.5 px-2 text-left font-black">이름</th>
                              <th className="py-1.5 px-2 text-center font-black">맞대결 승</th>
                              <th className="py-1.5 px-2 text-center font-black">득/실</th>
                              <th className="py-1.5 px-2 text-center font-black">득실차</th>
                              <th className="py-1.5 px-2 text-center font-black">다득</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {rd.table.map((r) => {
                              const isMe = r.entryId === standing.entry.id;
                              return (
                                <tr
                                  key={r.entryId}
                                  className={isMe ? 'bg-amber-50/80 font-black' : 'bg-white'}
                                >
                                  <td className="py-1.5 px-2 text-slate-900">
                                    {r.name}
                                    {isMe && (
                                      <span className="ml-1 text-[9px] font-black text-amber-700">
                                        (선택)
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2 text-center font-bold text-slate-800">
                                    {r.h2h}승
                                  </td>
                                  <td className="py-1.5 px-2 text-center text-slate-600">
                                    {r.subFor}/{r.subAgainst}
                                  </td>
                                  <td
                                    className={`py-1.5 px-2 text-center font-black ${
                                      r.subDiff > 0
                                        ? 'text-blue-700'
                                        : r.subDiff < 0
                                        ? 'text-rose-600'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    {r.subDiff > 0 ? `+${r.subDiff}` : r.subDiff}
                                  </td>
                                  <td className="py-1.5 px-2 text-center font-bold text-slate-700">
                                    {r.subFor}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* 동률자 간 맞대결 경기 목록 */}
                    {rd.matches.length > 0 && (
                      <div className="pt-1 space-y-1">
                        {rd.matches.map((m, mIdx) => {
                          const winnerName =
                            m.winnerId === m.aId
                              ? m.aName
                              : m.winnerId === m.bId
                              ? m.bName
                              : '무승부';
                          return (
                            <div
                              key={`m-${mIdx}`}
                              className="flex items-center justify-between text-[11px] px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-100"
                            >
                              <span className="font-bold text-slate-700">
                                {m.aName} vs {m.bName}
                              </span>
                              <span className="font-black text-slate-900">
                                {m.aScore}-{m.bScore}{' '}
                                <span className="text-blue-700">({winnerName} 승)</span>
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

          {/* 4. 완전 동률(TIE)일 때 수동 순위 확정 UI (index.html openRankPortal) */}
          {isTie && (
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-amber-950">
                  ✋ 완전 동률 수동 순위 확정 (추첨 · 가위바위보 등)
                </span>
              </div>

              {canEditManualRank && onSelectManualRank ? (
                <>
                  <p className="text-[11px] font-bold text-amber-900/80">
                    {standing.entry.name} 선수의 최종 순위를 선택해 주세요. 확정된 순위는 본선
                    대진표에 즉시 반영됩니다.
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: tieMembers.length }, (_, idx) => {
                      const r = baseRank + idx;
                      const owner = usedRankOwner.get(r);
                      const isMine = myManualRank === r;
                      const takenByOther = Boolean(owner && !isMine);
                      return (
                        <button
                          key={`pick-${r}`}
                          type="button"
                          disabled={takenByOther}
                          onClick={() => {
                            onSelectManualRank(groupNo, standing.entry.id, r);
                            onClose();
                          }}
                          className={`h-10 rounded-xl font-black text-xs border transition flex flex-col items-center justify-center ${
                            isMine
                              ? 'bg-slate-900 text-white border-slate-900 shadow'
                              : takenByOther
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                              : 'bg-white text-slate-900 border-amber-300 hover:bg-amber-100 hover:border-amber-500'
                          }`}
                          title={takenByOther ? `${owner}님이 이미 ${r}위로 확정` : `${r}위로 확정`}
                        >
                          <span className="inline-flex items-center gap-1">
                            {isMine && <Check className="w-3.5 h-3.5" />}
                            {r}위
                          </span>
                          {takenByOther && (
                            <span className="text-[9px] font-bold text-slate-400 truncate max-w-full px-1">
                              ({owner})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {myManualRank !== undefined && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectManualRank(groupNo, standing.entry.id, null);
                        onClose();
                      }}
                      className="w-full h-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-black text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 확정 해제 (자동으로 되돌리기)
                    </button>
                  )}
                </>
              ) : (
                <p className="text-[11px] font-bold text-amber-900/80">
                  완전 동률 수동 순위 확정은 임원(편집 모드) 인증 후 변경할 수 있습니다.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
