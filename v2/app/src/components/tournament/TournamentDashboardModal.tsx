// v2/app/src/components/tournament/TournamentDashboardModal.tsx
// 대회 접수·진행 현황 대시보드 + 4시트 엑셀(.xlsx) 원클릭 내보내기 모달

import { useMemo, useState } from 'react';
import { BarChart3, Download, Building2, ClipboardList, X } from 'lucide-react';
import {
  buildTournamentDashboardData,
  exportTournamentToExcel,
} from '../../core/excelExporter';
import type { DaejeonTournamentDataset, GroupMatchScore } from '../../core/tournamentEngine';

interface TournamentDashboardModalProps {
  open: boolean;
  onClose: () => void;
  dataset: DaejeonTournamentDataset;
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  onJumpToDivision?: (divisionId: string) => void;
}

export function TournamentDashboardModal({
  open,
  onClose,
  dataset,
  groupScoresByDiv,
  bracketScoresByDiv,
  onJumpToDivision,
}: TournamentDashboardModalProps) {
  const [tab, setTab] = useState<'divisions' | 'clubs'>('divisions');
  const [exporting, setExporting] = useState(false);

  const dashboard = useMemo(
    () => buildTournamentDashboardData(dataset, groupScoresByDiv, bracketScoresByDiv),
    [dataset, groupScoresByDiv, bracketScoresByDiv]
  );

  if (!open) return null;

  const totalPct = dashboard.totals.totalGroups
    ? Math.round((dashboard.totals.completedGroups / dashboard.totals.totalGroups) * 100)
    : 0;

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportTournamentToExcel(dataset, groupScoresByDiv, bracketScoresByDiv);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-5xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-amber-400" />
              <h2 className="text-base md:text-lg font-black">
                대회 접수·진행 현황 대시보드
              </h2>
            </div>
            <div className="text-xs text-slate-300 font-semibold mt-0.5">
              {dataset.tournamentTitle} · 전체 종목·선수·팀·동호회 집계
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExport}
              disabled={exporting}
              className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow transition"
            >
              <Download className="w-4 h-4" />
              {exporting ? '엑셀 생성 중…' : '전체 현황 엑셀(.xlsx) 다운로드'}
            </button>
            <button
              onClick={onClose}
              className="h-9 w-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-4 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">전체 종목</div>
            <div className="text-xl font-black text-slate-900">{dashboard.totals.divisions}개</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">개인단식</div>
            <div className="text-xl font-black text-blue-700">
              {dashboard.totals.singles.toLocaleString()}명
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">단체전</div>
            <div className="text-xl font-black text-indigo-700">
              {dashboard.totals.teams.toLocaleString()}팀
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500">참가 동호회</div>
            <div className="text-xl font-black text-emerald-700">
              {dashboard.totals.uniqueClubs}개
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3 col-span-2 sm:col-span-1">
            <div className="text-[11px] font-bold text-slate-500">예선 진행률</div>
            <div className="text-xl font-black text-amber-600">
              {totalPct}%{' '}
              <span className="text-xs font-bold text-slate-400">
                ({dashboard.totals.completedGroups}/{dashboard.totals.totalGroups}조)
              </span>
            </div>
          </div>
        </div>

        {/* Sub Tabs */}
        <div className="px-4 pt-3 pb-2 bg-white border-b border-slate-200 flex items-center gap-2 shrink-0">
          <button
            onClick={() => setTab('divisions')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition ${
              tab === 'divisions'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" /> 종목별 현황 ({dashboard.divisionRows.length})
          </button>
          <button
            onClick={() => setTab('clubs')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition ${
              tab === 'clubs'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" /> 동호회별 참가 현황 ({dashboard.clubRows.length})
          </button>
          <span className="ml-auto text-[11px] font-semibold text-slate-400 hidden sm:inline">
            ※ 엑셀 파일에는 요약·단식명단·단체전명단·동호회집계 4개 시트가 포함됩니다
          </span>
        </div>

        {/* Scrollable Table Body */}
        <div className="flex-1 overflow-auto p-4">
          {tab === 'divisions' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-200 text-slate-500">
                  <th className="py-2 px-2.5 font-extrabold">종목명</th>
                  <th className="py-2 px-2 font-extrabold text-right">참가</th>
                  <th className="py-2 px-2 font-extrabold text-center">예선 진행</th>
                  <th className="py-2 px-2 font-extrabold text-center">본선</th>
                  <th className="py-2 px-2.5 font-extrabold">우승</th>
                  <th className="py-2 px-2.5 font-extrabold hidden md:table-cell">준우승</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.divisionRows.map((row) => {
                  const pct = row.groupCount
                    ? Math.round((row.completedGroups / row.groupCount) * 100)
                    : 0;
                  return (
                    <tr
                      key={row.divisionId}
                      onClick={() => {
                        if (onJumpToDivision) {
                          onJumpToDivision(row.divisionId);
                          onClose();
                        }
                      }}
                      className="hover:bg-blue-50/70 cursor-pointer transition"
                    >
                      <td className="py-2.5 px-2.5 font-black text-slate-900">
                        <span
                          className={`inline-block text-[10px] px-1.5 py-0.5 rounded mr-1.5 font-black ${
                            row.eventType === 'team'
                              ? 'bg-indigo-100 text-indigo-700'
                              : row.gender === '여'
                              ? 'bg-pink-100 text-pink-700'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {row.eventType === 'team' ? '단체' : row.gender}
                        </span>
                        {row.title}
                      </td>
                      <td className="py-2.5 px-2 text-right font-extrabold text-slate-700 whitespace-nowrap">
                        {row.entryCount}
                        {row.eventType === 'team' ? '팀' : '명'}
                      </td>
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                            pct === 100
                              ? 'bg-emerald-100 text-emerald-800'
                              : pct > 0
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {row.completedGroups}/{row.groupCount}조 ({pct}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center font-black text-slate-700">
                        {row.bracketSize}강
                      </td>
                      <td className="py-2.5 px-2.5 font-extrabold text-red-700">{row.champion}</td>
                      <td className="py-2.5 px-2.5 font-bold text-blue-700 hidden md:table-cell">
                        {row.runnerUp}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-200 text-slate-500">
                  <th className="py-2 px-2.5 font-extrabold w-12">순위</th>
                  <th className="py-2 px-2.5 font-extrabold">동호회명</th>
                  <th className="py-2 px-2.5 font-extrabold text-right">개인단식</th>
                  <th className="py-2 px-2.5 font-extrabold text-right">단체전 팀</th>
                  <th className="py-2 px-2.5 font-extrabold text-right">단체전 인원</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.clubRows.map((c, idx) => (
                  <tr key={c.club} className="hover:bg-slate-50">
                    <td className="py-2 px-2.5 font-black text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-2.5 font-black text-slate-900">{c.club}</td>
                    <td className="py-2 px-2.5 text-right font-extrabold text-blue-700">
                      {c.singlesCount}명
                    </td>
                    <td className="py-2 px-2.5 text-right font-extrabold text-indigo-700">
                      {c.teamCount}팀
                    </td>
                    <td className="py-2 px-2.5 text-right font-bold text-slate-600">
                      {c.teamMembersCount}명
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
