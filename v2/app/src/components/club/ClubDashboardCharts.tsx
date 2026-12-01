// v2/app/src/components/club/ClubDashboardCharts.tsx
// 기존 index.html / dashboard.js와 100% 동일한 Chart.js 기반 대시보드 차트 컴포넌트 모음
// - RankingBarCanvas: 종합 랭킹 4종 (세로 막대 · 클릭 시 선수 선택)
// - ScoreTrendCanvas: 대회별 점수와 누적 추이 4종 (복합 · 꺾은선 · 막대 · 6각 능력치)
// - OpponentsChartCanvas: 주요 상대별 전적 5종 (승·패 · 승률 · 도넛 · 폴라 · 버블)

import { useEffect, useRef } from 'react';
import { Chart, registerables, type ChartConfiguration } from 'chart.js';

Chart.register(...registerables);

// dashboard.js와 100% 동일한 색상 팔레트 & 기본 스타일
const DX = {
  win: '#1d4ed8',
  lose: '#dc2626',
  accent: '#1e40af',
  accentSoft: '#93b4ea',
  ink: '#0f172a',
  text: '#475569',
  grid: '#e8edf3',
  palette: [
    '#1e40af',
    '#2563eb',
    '#60a5fa',
    '#0f766e',
    '#14b8a6',
    '#5eead4',
    '#475569',
    '#94a3b8',
    '#7c3aed',
    '#a78bfa',
    '#b45309',
    '#d6a756',
  ],
};

Chart.defaults.font.family =
  '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, system-ui, Roboto, "Noto Sans KR", sans-serif';
Chart.defaults.font.size = 11.5;
Chart.defaults.color = DX.text;
Chart.defaults.borderColor = DX.grid;
Chart.defaults.plugins.legend.labels.usePointStyle = true;
Chart.defaults.plugins.legend.labels.boxWidth = 8;
Chart.defaults.plugins.legend.labels.boxHeight = 8;
Chart.defaults.plugins.tooltip.padding = 10;

export interface ChartHistoryItem {
  date: string;
  points: number;
  cumulativePoints: number;
  detail: string;
  dayWin: number;
  dayLose: number;
}

export interface ChartOppItem {
  oppName: string;
  coAttend: number;
  played: number;
  wins: number;
  losses: number;
}

export interface ChartRadarProfile {
  name: string;
  attendCount: number;
  totalTourneys: number;
  played: number;
  wins: number;
  setsWon: number;
  setsLost: number;
  bracketPlayed: number;
  bracketWins: number;
  totalPoints: number;
  podiumCount: number;
}

/** 1. 종합 랭킹 4종 세로 막대 차트 (Chart.js) */
export function RankingBarCanvas({
  items,
  unit,
  onSelectPlayer,
}: {
  items: { name: string; value: number }[];
  unit: string;
  onSelectPlayer: (name: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const top10 = items.slice(0, 10);
    const labels = top10.map((x) => x.name);
    const values = top10.map((x) => x.value);

    chartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: unit,
            data: values,
            backgroundColor: DX.accent,
            hoverBackgroundColor: '#2563eb',
            borderRadius: 4,
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.label}: ${ctx.parsed.y}${unit}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { autoSkip: false, font: { size: 11 }, maxRotation: 45, minRotation: 45 },
          },
          y: {
            beginAtZero: true,
            ticks: { precision: 0 },
          },
        },
        onClick: (_, elements) => {
          if (elements.length > 0) {
            const name = labels[elements[0].index];
            if (name) onSelectPlayer(name);
          }
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [items, unit, onSelectPlayer]);

  if (items.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs font-bold text-slate-400">
        아직 기록이 없습니다.
      </div>
    );
  }

  return (
    <div className="relative w-full h-44 sm:h-48 px-2 py-2">
      <canvas ref={canvasRef} />
    </div>
  );
}

/** 2. 대회별 점수와 누적 추이 4종 (복합 · 꺾은선 · 막대 · 6각 능력치 — Chart.js) */
export function ScoreTrendCanvas({
  history,
  mode,
  radarProfile,
}: {
  history: ChartHistoryItem[];
  mode: 'combo' | 'line' | 'bar' | 'radar';
  radarProfile: ChartRadarProfile;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const labels = history.map((h) => h.date.slice(5));
    const ptsData = history.map((h) => h.points);
    const cumData = history.map((h) => h.cumulativePoints);
    const dayWins = history.map((h) => h.dayWin);

    let config: ChartConfiguration;

    if (mode === 'radar') {
      const p = radarProfile;
      const totalTourneys = Math.max(p.totalTourneys, 1);
      const attendScore = Math.min(100, Math.round((p.attendCount / totalTourneys) * 100));
      const matchWinScore = p.played > 0 ? Math.round((p.wins / p.played) * 100) : 0;
      const setTotal = p.setsWon + p.setsLost;
      const setScore = setTotal > 0 ? Math.round((p.setsWon / setTotal) * 100) : 0;
      const bracketScore = p.bracketPlayed > 0 ? Math.round((p.bracketWins / p.bracketPlayed) * 100) : 0;
      const avgPtsScore =
        p.attendCount > 0 ? Math.min(100, Math.round((p.totalPoints / p.attendCount / 7) * 100)) : 0;
      const podiumScore =
        p.attendCount > 0 ? Math.min(100, Math.round((p.podiumCount / p.attendCount) * 100)) : 0;

      config = {
        type: 'radar',
        data: {
          labels: [
            '출석 성실도',
            '통산 매치승률',
            '세트 득실률',
            '본선 토너먼트 승률',
            '입상 비율',
            '대회당 득점력',
          ],
          datasets: [
            {
              label: `${p.name} 능력치 지수 (100점 만점 환산)`,
              data: [attendScore, matchWinScore, setScore, bracketScore, podiumScore, avgPtsScore],
              backgroundColor: 'rgba(30, 64, 175, 0.14)',
              borderColor: DX.accent,
              pointBackgroundColor: DX.accent,
              borderWidth: 2,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            r: {
              min: 0,
              max: 100,
              ticks: { stepSize: 20 },
            },
          },
        },
      };
    } else if (mode === 'line') {
      config = {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: '누적 승점 (점)',
              data: cumData,
              borderColor: DX.accent,
              backgroundColor: 'rgba(30, 64, 175, 0.08)',
              fill: true,
              tension: 0.3,
              pointRadius: 3.5,
            },
            {
              label: '대회별 획득 점수 (점)',
              data: ptsData,
              borderColor: '#60a5fa',
              backgroundColor: '#60a5fa',
              fill: false,
              tension: 0.2,
              pointRadius: 3.5,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            tooltip: {
              callbacks: {
                afterBody: (items) => {
                  const idx = items[0]?.dataIndex;
                  const h = idx !== undefined ? history[idx] : null;
                  return h ? `상세: ${h.detail} (당일 ${h.dayWin}승 ${h.dayLose}패)` : '';
                },
              },
            },
          },
        },
      };
    } else if (mode === 'bar') {
      config = {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: '획득 점수 (점)',
              data: ptsData,
              backgroundColor: DX.accentSoft,
              borderRadius: 4,
            },
            {
              label: '당일 승리 수 (승)',
              data: dayWins,
              backgroundColor: DX.win,
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            tooltip: {
              callbacks: {
                afterBody: (items) => {
                  const idx = items[0]?.dataIndex;
                  const h = idx !== undefined ? history[idx] : null;
                  return h ? `내역: ${h.detail}` : '';
                },
              },
            },
          },
        },
      };
    } else {
      // 기본값: combo (막대 + 누적 꺾은선 복합 차트)
      config = {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              type: 'line',
              label: '누적 승점',
              data: cumData,
              borderColor: DX.accent,
              backgroundColor: 'rgba(30, 64, 175, 0.08)',
              borderWidth: 2.5,
              pointRadius: 3,
              tension: 0.25,
              yAxisID: 'y1',
            },
            {
              type: 'bar',
              label: '대회별 획득 점수',
              data: ptsData,
              backgroundColor: DX.accentSoft,
              borderRadius: 4,
              yAxisID: 'y',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            tooltip: {
              callbacks: {
                afterBody: (items) => {
                  const idx = items[0]?.dataIndex;
                  const h = idx !== undefined ? history[idx] : null;
                  return h ? `내역: ${h.detail}\n당일 전적: ${h.dayWin}승 ${h.dayLose}패` : '';
                },
              },
            },
          },
          scales: {
            x: {
              ticks: { maxRotation: 45, minRotation: 45, font: { size: 10.5 } },
            },
            y: {
              type: 'linear',
              position: 'left',
              beginAtZero: true,
              max: 9,
              title: { display: true, text: '대회 획득 점수' },
            },
            y1: {
              type: 'linear',
              position: 'right',
              beginAtZero: true,
              grid: { drawOnChartArea: false },
              title: { display: true, text: '누적 승점' },
            },
          },
        },
      };
    }

    chartRef.current = new Chart(canvas, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [history, mode, radarProfile]);

  return (
    <div className="relative w-full h-[290px]">
      <canvas ref={canvasRef} />
    </div>
  );
}

/** 3. 주요 상대별 전적 5종 (승·패 · 승률 · 도넛 · 폴라 · 버블 — Chart.js) */
export function OpponentsChartCanvas({
  opponents,
  mode,
  onSelectOpponent,
}: {
  opponents: ChartOppItem[];
  mode: 'stackedBar' | 'winRateBar' | 'doughnut' | 'polarArea' | 'bubble';
  onSelectOpponent: (oppName: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const topOpps = opponents.slice(0, 12);
    const labels = topOpps.map((o) => o.oppName);
    const wins = topOpps.map((o) => o.wins);
    const losses = topOpps.map((o) => o.losses);
    const playedArr = topOpps.map((o) => o.played);
    const winRates = topOpps.map((o) => (o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0));

    const handleClick = (_: unknown, elements: { index: number; datasetIndex: number }[]) => {
      if (elements.length === 0) return;
      const idx = mode === 'bubble' ? elements[0].datasetIndex : elements[0].index;
      const target = topOpps[idx];
      if (target) onSelectOpponent(target.oppName);
    };

    let config: ChartConfiguration;

    if (mode === 'winRateBar') {
      config = {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: '상대 승률 (%)',
              data: winRates,
              backgroundColor: winRates.map((wr) => (wr >= 50 ? DX.win : DX.lose)),
              borderRadius: 5,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { grid: { display: false }, ticks: { autoSkip: false, font: { size: 11 } } },
            y: { beginAtZero: true, max: 100, title: { display: true, text: '승률 (%)' } },
          },
          plugins: {
            tooltip: {
              callbacks: {
                afterLabel: (item) => {
                  const o = topOpps[item.dataIndex];
                  return o
                    ? `전적: ${o.played}전 ${o.wins}승 ${o.losses}패 (동반대회 ${o.coAttend}회)`
                    : '';
                },
              },
            },
          },
          onClick: handleClick,
        },
      };
    } else if (mode === 'doughnut' || mode === 'polarArea') {
      const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 768;
      config = {
        type: mode,
        data: {
          labels: topOpps.map((o) => `${o.oppName} (${o.played}전)`),
          datasets: [
            {
              label: '맞대결 횟수',
              data: playedArr,
              backgroundColor: DX.palette,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: isNarrow ? 'bottom' : 'right',
              labels: { boxWidth: 10, font: { size: 11 } },
            },
            tooltip: {
              callbacks: {
                afterLabel: (item) => {
                  const o = topOpps[item.dataIndex];
                  const wr = o && o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0;
                  return o
                    ? `승패: ${o.wins}승 ${o.losses}패 (승률 ${wr}%) · 동반출전 ${o.coAttend}회`
                    : '';
                },
              },
            },
          },
          onClick: handleClick,
        },
      };
    } else if (mode === 'bubble') {
      config = {
        type: 'bubble',
        data: {
          datasets: topOpps.map((o, i) => ({
            label: o.oppName,
            data: [
              {
                x: o.played,
                y: o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0,
                r: Math.max(6, Math.min(22, o.coAttend * 1.5 + 4)),
              },
            ],
            backgroundColor: `${DX.palette[i % DX.palette.length]}cc`,
            borderColor: DX.palette[i % DX.palette.length],
          })),
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: {
              title: { display: true, text: '맞대결 경기 수 (전)' },
              beginAtZero: true,
              ticks: { precision: 0 },
            },
            y: {
              title: { display: true, text: '상대 승률 (%)' },
              min: 0,
              max: 105,
            },
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctxItem) => {
                  const o = topOpps[ctxItem.datasetIndex];
                  if (!o) return '';
                  const wr = o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0;
                  return `${o.oppName}: ${o.played}전 ${o.wins}승 ${o.losses}패 (승률 ${wr}%, 동반대회 ${o.coAttend}회)`;
                },
              },
            },
          },
          onClick: handleClick,
        },
      };
    } else {
      // 기본값: stackedBar (가로 승/패 비교 막대)
      config = {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: '승리 (승)',
              data: wins,
              backgroundColor: DX.win,
              borderRadius: 4,
            },
            {
              label: '패배 (패)',
              data: losses,
              backgroundColor: DX.lose,
              borderRadius: 4,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: {
              stacked: true,
              beginAtZero: true,
              ticks: { precision: 0 },
              title: { display: true, text: '맞대결 경기 수' },
            },
            y: {
              stacked: true,
              ticks: {
                autoSkip: false,
                font: { size: 11.5 },
                color: DX.ink,
              },
            },
          },
          plugins: {
            tooltip: {
              callbacks: {
                afterBody: (items) => {
                  const idx = items[0]?.dataIndex;
                  const o = idx !== undefined ? topOpps[idx] : null;
                  if (!o) return '';
                  const wr = o.played > 0 ? Math.round((o.wins / o.played) * 100) : 0;
                  return `상대 승률: ${wr}% (${o.played}전 ${o.wins}승 ${o.losses}패)\n함께 참가한 대회: ${o.coAttend}회`;
                },
              },
            },
          },
          onClick: handleClick,
        },
      };
    }

    chartRef.current = new Chart(canvas, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [opponents, mode, onSelectOpponent]);

  if (opponents.length === 0) {
    return (
      <div className="h-[290px] flex items-center justify-center text-xs font-bold text-slate-400">
        맞대결 기록이 없습니다.
      </div>
    );
  }

  return (
    <div className="relative w-full h-[290px]">
      <canvas ref={canvasRef} />
    </div>
  );
}
