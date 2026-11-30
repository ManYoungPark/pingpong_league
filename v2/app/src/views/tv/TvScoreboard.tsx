import { Link, useParams } from 'react-router-dom';
import { usePortal } from '../../core/PortalContext';

export function TvScoreboard() {
  const { tournamentId } = useParams();
  const { tournaments, courts } = usePortal();
  const tourney = tournaments.find((t) => t.id === tournamentId) || tournaments[0];
  const calling = courts.filter((c) => c.status === 'calling');
  const playing = courts.filter((c) => c.status === 'playing').slice(0, 12);

  return (
    <div className="min-h-screen bg-slate-950 text-white p-6 md:p-8">
      <header className="flex items-center justify-between border-b border-slate-800 pb-5 mb-6">
        <div>
          <div className="inline-flex items-center gap-2 text-emerald-400 font-black text-sm mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE 체육관 대형 TV 전광판
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight">{tourney?.title}</h1>
        </div>
        <Link
          to="/"
          className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 text-sm font-bold hover:bg-slate-800"
        >
          ← 포털로 돌아가기
        </Link>
      </header>

      {/* Calling Tables Banner */}
      <section className="mb-8">
        <h2 className="text-lg font-black text-amber-400 mb-3">
          🔔 지금 입장 호출 중인 테이블 ({calling.length}곳)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {calling.map((c) => (
            <div
              key={c.tableNo}
              className="rounded-2xl bg-amber-950/70 border-2 border-amber-400 p-5 shadow-lg"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-3xl font-black text-amber-300">{c.tableNo}번 테이블</span>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-amber-400 text-slate-950">
                  {c.elapsed}
                </span>
              </div>
              <div className="text-lg font-extrabold text-white">{c.matchLabel}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Active Courts Grid */}
      <section>
        <h2 className="text-lg font-black text-emerald-400 mb-3">🏓 실시간 경기 진행 현황</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          {playing.map((c) => (
            <div key={c.tableNo} className="rounded-xl bg-slate-900 border border-slate-800 p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-lg font-black text-sky-400">{c.tableNo}번</span>
                <span className="text-xs font-bold text-slate-400">{c.elapsed}</span>
              </div>
              <div className="text-sm font-bold text-slate-200">{c.matchLabel}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
