// v2/app/src/components/club/ClubWeeklyScoreSheet.tsx
// 동호회 주차별 누적 승점 엑셀 시트 뷰 & .xlsx 파일 다운로드
// 행: 전체 선수 (순위·이름·부수·출석·총점 틀고정) / 열: 날짜별 리그 (01-02 ~ 12-11)

import { useMemo, useState } from 'react';
import { Download, Search, Table2 } from 'lucide-react';

export interface WeeklySheetHistoryItem {
  slug: string;
  date: string;
  points: number;
  cumulativePoints: number;
  detail: string;
  dayWin: number;
  dayLose: number;
}

export interface WeeklySheetPlayer {
  name: string;
  grade: string;
  attendCount: number;
  totalPoints: number;
  tourneyHistory: WeeklySheetHistoryItem[];
}

interface ClubWeeklyScoreSheetProps {
  clubName: string;
  players: WeeklySheetPlayer[];
  onSelectPlayer?: (name: string) => void;
}

function getCellTone(detail: string, points: number): string {
  if (detail.includes('전체 우승') || detail.includes('상위 우승')) {
    return 'bg-amber-100/90 text-amber-900 font-black';
  }
  if (detail.includes('전체 준우승') || detail.includes('상위 준우승')) {
    return 'bg-sky-100/90 text-sky-900 font-extrabold';
  }
  if (detail.includes('하위 우승')) {
    return 'bg-emerald-100/85 text-emerald-900 font-extrabold';
  }
  if (points > 2) {
    return 'bg-indigo-50 text-indigo-800 font-bold';
  }
  return 'bg-white text-slate-600 font-semibold';
}

export function ClubWeeklyScoreSheet({
  clubName,
  players,
  onSelectPlayer,
}: ClubWeeklyScoreSheetProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [searchQ, setSearchQ] = useState('');

  // 모든 날짜(YYYY-MM-DD) 오름차순 추출 + 월 목록 추출
  const { allDates, months, datePlayerMap, sortedPlayers } = useMemo(() => {
    const dateSet = new Set<string>();
    const map = new Map<string, Map<string, WeeklySheetHistoryItem>>();

    for (const p of players) {
      const pMap = new Map<string, WeeklySheetHistoryItem>();
      for (const h of p.tourneyHistory) {
        if (!h.date) continue;
        dateSet.add(h.date);
        pMap.set(h.date, h);
      }
      map.set(p.name, pMap);
    }

    const dates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
    const monthSet = new Set(dates.map((d) => d.slice(0, 7)));
    const monthList = Array.from(monthSet).sort((a, b) => a.localeCompare(b));

    const sorted = [...players].sort(
      (a, b) =>
        b.totalPoints - a.totalPoints ||
        b.attendCount - a.attendCount ||
        a.name.localeCompare(b.name, 'ko')
    );

    return {
      allDates: dates,
      months: monthList,
      datePlayerMap: map,
      sortedPlayers: sorted,
    };
  }, [players]);

  const visibleDates = useMemo(
    () =>
      selectedMonth === 'ALL'
        ? allDates
        : allDates.filter((d) => d.startsWith(selectedMonth)),
    [allDates, selectedMonth]
  );

  const visiblePlayers = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return sortedPlayers
      .map((p, idx) => {
        const pMap = datePlayerMap.get(p.name);
        let periodPts = 0;
        let periodAttend = 0;
        for (const d of visibleDates) {
          const item = pMap?.get(d);
          if (item) {
            periodPts += item.points;
            periodAttend += 1;
          }
        }
        return {
          ...p,
          overallRank: idx + 1,
          periodPts,
          periodAttend,
        };
      })
      .filter((p) => (!q ? true : p.name.toLowerCase().includes(q)));
  }, [sortedPlayers, datePlayerMap, visibleDates, searchQ]);

  const dateAttendCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const d of visibleDates) {
      let c = 0;
      for (const p of sortedPlayers) {
        if (datePlayerMap.get(p.name)?.has(d)) c++;
      }
      counts[d] = c;
    }
    return counts;
  }, [visibleDates, sortedPlayers, datePlayerMap]);

  const handleDownloadXlsx = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    // Sheet 1: 주차별 점수표 (엑셀 매트릭스)
    const header = [
      '순위',
      '선수',
      '부수',
      selectedMonth === 'ALL' ? '총 출석' : `${selectedMonth} 출석`,
      selectedMonth === 'ALL' ? '누적 총점' : `${selectedMonth} 합계`,
      ...visibleDates.map((d) => d.slice(5)),
    ];

    const rows: Array<Array<string | number>> = [header];
    visiblePlayers.forEach((p, idx) => {
      const pMap = datePlayerMap.get(p.name);
      rows.push([
        selectedMonth === 'ALL' ? p.overallRank : idx + 1,
        p.name,
        p.grade || '',
        p.periodAttend,
        p.periodPts,
        ...visibleDates.map((d) => {
          const item = pMap?.get(d);
          return item ? item.points : '';
        }),
      ]);
    });

    rows.push([
      '',
      '날짜별 참가 인원',
      '',
      '',
      '',
      ...visibleDates.map((d) => dateAttendCounts[d] || 0),
    ]);

    const ws1 = XLSX.utils.aoa_to_sheet(rows);
    ws1['!cols'] = [
      { wch: 6 },
      { wch: 10 },
      { wch: 7 },
      { wch: 8 },
      { wch: 10 },
      ...visibleDates.map(() => ({ wch: 7 })),
    ];
    XLSX.utils.book_append_sheet(wb, ws1, '주차별_점수표');

    // Sheet 2: 날짜별 입상 상세 내역
    const detailRows: Array<Array<string | number>> = [
      ['날짜', '선수', '부수', '당일 점수', '점수 내역', '당일 승', '당일 패'],
    ];
    for (const d of visibleDates) {
      for (const p of sortedPlayers) {
        const item = datePlayerMap.get(p.name)?.get(d);
        if (!item) continue;
        detailRows.push([
          d,
          p.name,
          p.grade || '',
          item.points,
          item.detail,
          item.dayWin,
          item.dayLose,
        ]);
      }
    }
    const ws2 = XLSX.utils.aoa_to_sheet(detailRows);
    ws2['!cols'] = [
      { wch: 12 },
      { wch: 10 },
      { wch: 7 },
      { wch: 9 },
      { wch: 28 },
      { wch: 8 },
      { wch: 8 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, '날짜별_상세내역');

    const suffix = selectedMonth === 'ALL' ? '전체' : selectedMonth;
    XLSX.writeFile(wb, `${clubName}_주차별_점수검토표_${suffix}.xlsx`);
  };

  if (allDates.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
      {/* 헤더 & 컨트롤 */}
      <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
            <Table2 className="w-4 h-4 text-emerald-700" />
            <span>주차별 점수표 (엑셀 검토용)</span>
            <span className="text-[11px] font-bold text-slate-400">
              {visibleDates.length}회 · {visiblePlayers.length}명
            </span>
          </h3>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
            셀에 마우스를 올리면 당일 입상 내역이 보입니다 · 배점: 참가(+2), 상위 우승(+3)/준우승(+2)/4강(+1), 하위 우승(+2)/준우승(+1), 전체 통합(+4/+3/+2)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="선수 검색..."
              className="h-8 pl-8 pr-2.5 w-32 sm:w-40 rounded-lg border border-slate-300 text-xs font-bold outline-none focus:border-blue-600"
            />
          </div>

          <button
            type="button"
            onClick={handleDownloadXlsx}
            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-2xs transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>엑셀(.xlsx) 저장</span>
          </button>
        </div>
      </div>

      {/* 월별 필터 + 범례 */}
      <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setSelectedMonth('ALL')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-black transition ${
              selectedMonth === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            전체 ({allDates.length}회)
          </button>
          {months.map((ym) => {
            const label = `${Number(ym.slice(5))}월`;
            const active = selectedMonth === ym;
            return (
              <button
                key={ym}
                type="button"
                onClick={() => setSelectedMonth(ym)}
                className={`px-2 py-1 rounded-md text-[11px] font-extrabold transition ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-amber-100 border border-amber-300 inline-block" />
            상위/전체 우승
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-sky-100 border border-sky-300 inline-block" />
            상위/전체 준우승
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-300 inline-block" />
            하위 우승
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-indigo-50 border border-indigo-200 inline-block" />
            4강/하위 준우승
          </span>
        </div>
      </div>

      {/* 엑셀 그리드 테이블 (왼쪽 틀고정 + 가로/세로 스크롤) */}
      <div className="overflow-auto max-h-[540px] relative">
        <table className="border-collapse text-xs w-max min-w-full">
          <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700">
            <tr>
              <th className="sticky left-0 z-30 bg-slate-100 border-b border-r border-slate-300 px-2 py-2 text-center font-black w-[42px] min-w-[42px]">
                순위
              </th>
              <th className="sticky left-[42px] z-30 bg-slate-100 border-b border-r border-slate-300 px-2.5 py-2 text-left font-black w-[84px] min-w-[84px]">
                선수
              </th>
              <th className="sticky left-[126px] z-30 bg-slate-100 border-b border-r border-slate-300 px-1.5 py-2 text-center font-black w-[46px] min-w-[46px]">
                부수
              </th>
              <th className="sticky left-[172px] z-30 bg-slate-100 border-b border-r border-slate-300 px-1.5 py-2 text-center font-black w-[46px] min-w-[46px]">
                출석
              </th>
              <th className="sticky left-[218px] z-30 bg-blue-50 text-blue-900 border-b border-r-2 border-slate-300 px-2 py-2 text-center font-black w-[56px] min-w-[56px] shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]">
                총점
              </th>
              {visibleDates.map((d) => (
                <th
                  key={d}
                  className="border-b border-r border-slate-200 px-1.5 py-2 text-center font-extrabold text-[11px] whitespace-nowrap min-w-[46px]"
                  title={d}
                >
                  {d.slice(5)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {visiblePlayers.map((p, idx) => {
              const pMap = datePlayerMap.get(p.name);
              const rowBg = idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50';
              return (
                <tr key={p.name} className="hover:bg-blue-50/40 transition-colors">
                  <td
                    className={`sticky left-0 z-10 ${rowBg} border-b border-r border-slate-200 px-2 py-1.5 text-center font-bold text-slate-500`}
                  >
                    {selectedMonth === 'ALL' ? p.overallRank : idx + 1}
                  </td>
                  <td
                    className={`sticky left-[42px] z-10 ${rowBg} border-b border-r border-slate-200 px-2.5 py-1.5 text-left font-black text-slate-900 whitespace-nowrap`}
                  >
                    {onSelectPlayer ? (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(p.name)}
                        className="hover:text-blue-700 hover:underline text-left"
                      >
                        {p.name}
                      </button>
                    ) : (
                      p.name
                    )}
                  </td>
                  <td
                    className={`sticky left-[126px] z-10 ${rowBg} border-b border-r border-slate-200 px-1.5 py-1.5 text-center text-[11px] font-bold text-slate-500`}
                  >
                    {p.grade || '-'}
                  </td>
                  <td
                    className={`sticky left-[172px] z-10 ${rowBg} border-b border-r border-slate-200 px-1.5 py-1.5 text-center font-bold text-slate-700`}
                  >
                    {p.periodAttend}
                  </td>
                  <td className="sticky left-[218px] z-10 bg-blue-50/90 border-b border-r-2 border-slate-300 px-2 py-1.5 text-center font-black text-blue-900 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]">
                    {p.periodPts}
                  </td>
                  {visibleDates.map((d) => {
                    const item = pMap?.get(d);
                    if (!item) {
                      return (
                        <td
                          key={d}
                          className="border-b border-r border-slate-100 px-1 py-1.5 text-center text-slate-300"
                        >
                          ·
                        </td>
                      );
                    }
                    const tone = getCellTone(item.detail, item.points);
                    return (
                      <td
                        key={d}
                        title={`${d} · ${p.name} · ${item.points}점 (${item.detail}) · 당일 ${item.dayWin}승 ${item.dayLose}패`}
                        className={`border-b border-r border-slate-200/80 px-1 py-1.5 text-center cursor-default ${tone}`}
                      >
                        {item.points}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>

          <tfoot className="sticky bottom-0 z-20 bg-slate-100 font-black text-slate-700">
            <tr>
              <td
                colSpan={5}
                className="sticky left-0 z-30 bg-slate-100 border-t-2 border-r-2 border-slate-300 px-3 py-2 text-right text-[11px] shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
              >
                날짜별 참가 인원 (명)
              </td>
              {visibleDates.map((d) => (
                <td
                  key={d}
                  className="border-t-2 border-r border-slate-300 px-1 py-2 text-center text-[11px] text-slate-800"
                >
                  {dateAttendCounts[d] || 0}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
