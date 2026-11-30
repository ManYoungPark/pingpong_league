import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Tv, ShieldCheck, Trophy, Users, LayoutGrid } from 'lucide-react';
import { usePortal } from '../../core/PortalContext';

export function DesktopPortal() {
  const { dbConnected, tournaments, players, matches, courts } = usePortal();
  const [selectedTourneyId, setSelectedTourneyId] = useState(tournaments[0]?.id ?? '');
  const [query, setQuery] = useState('');

  const selectedTourney = tournaments.find((t) => t.id === selectedTourneyId) || tournaments[0];
  const filteredPlayers = query.trim()
    ? players.filter(
        (p) =>
          p.name.includes(query.trim()) ||
          p.clubName.includes(query.trim()) ||
          p.regionGrades.some((g) => g.region.includes(query.trim()))
      )
    : players;

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Desktop Wide Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <span className="text-xl font-black tracking-tight text-slate-900">🏓 핑퐁라이브 v2</span>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
              PC 와이드 포털
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                dbConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              {dbConnected ? '⚡ Supabase pingpong_v2 실시간 연결됨' : '🧪 데모 데이터 모드 (SQL 실행 시 자동 전환)'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="선수명 · 클럽 · 지역(서울/구미) 검색"
                className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold focus:bg-white focus:border-blue-600 outline-none"
              />
            </div>
            <Link
              to="/tv/yuseong-15"
              className="inline-flex items-center gap-1.5 bg-slate-900 text-white text-sm font-bold px-3.5 py-2 rounded-xl hover:bg-slate-800"
            >
              <Tv className="w-4 h-4" /> TV 전광판
            </Link>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 bg-blue-600 text-white text-sm font-bold px-3.5 py-2 rounded-xl hover:bg-blue-700"
            >
              <ShieldCheck className="w-4 h-4" /> 관리자 콘솔
            </Link>
          </div>
        </div>
      </header>

      {/* Desktop 2-Column Layout: Left Sidebar (Tournaments) + Right Wide Board */}
      <div className="max-w-7xl mx-auto p-6 grid grid-cols-12 gap-6">
        {/* Left Sidebar */}
        <aside className="col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <h2 className="text-sm font-black text-slate-800 mb-3 flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-blue-600" /> 진행 중 · 예정 · 역대 대회
            </h2>
            <div className="space-y-2.5">
              {tournaments.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedTourneyId(t.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition ${
                    selectedTourneyId === t.id
                      ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {t.type === 'club_league' ? '동호회 리그' : '시·구 오픈대회'}
                    </span>
                    <span
                      className={`text-[11px] font-extrabold ${
                        t.status === 'live'
                          ? 'text-emerald-600'
                          : t.status === 'open'
                          ? 'text-blue-600'
                          : 'text-slate-400'
                      }`}
                    >
                      {t.status === 'live' ? '● LIVE' : t.status === 'open' ? '접수 중' : '종료'}
                    </span>
                  </div>
                  <div className="text-sm font-black text-slate-900">{t.title}</div>
                  <div className="text-xs text-slate-500 font-semibold mt-1">
                    {t.matchDate} · {t.participants}명 · {t.location}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Multi-region Player Directory */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <h2 className="text-sm font-black text-slate-800 mb-3 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-600" /> 선수 다중 지역 부수 · 레이팅 ({filteredPlayers.length}명)
            </h2>
            <div className="space-y-2.5">
              {filteredPlayers.map((p) => (
                <div key={p.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-sm text-slate-900">
                      {p.name}{' '}
                      <span className="text-xs font-semibold text-slate-500">({p.clubName})</span>
                    </span>
                    <span className="text-xs font-extrabold text-emerald-700">ELO {p.openElo}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {p.clubGrade && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-slate-200">
                        {p.clubGrade}
                      </span>
                    )}
                    {p.regionGrades.map((g, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200"
                      >
                        {g.region} {g.gradeLabel}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Right Wide Main Board */}
        <section className="col-span-8 space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h1 className="text-xl font-black text-slate-900">{selectedTourney?.title}</h1>
                <p className="text-sm text-slate-500 font-semibold mt-0.5">
                  📅 {selectedTourney?.matchDate} · 📍 {selectedTourney?.location} · 👥 {selectedTourney?.participants}명 · 🏓 탁구대 {selectedTourney?.tablesCount}대
                </p>
              </div>
              <span className="text-sm font-black px-3.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                진행률 {selectedTourney?.progressPct}%
              </span>
            </div>

            {/* Wide Match Grid (Side-by-Side Bracket Cards) */}
            <h3 className="text-sm font-black text-slate-700 mb-3 flex items-center gap-1.5">
              <LayoutGrid className="w-4 h-4 text-blue-600" /> 실시간 본선 매치 보드 (단식 · 복식 · 단체전)
            </h3>
            <div className="grid grid-cols-2 gap-3.5">
              {matches.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border-2 p-4 ${
                    m.status === 'calling'
                      ? 'border-amber-400 bg-amber-50/40'
                      : m.status === 'playing'
                      ? 'border-emerald-400 bg-emerald-50/20'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-extrabold mb-2">
                    <span className="text-slate-600">
                      {m.eventType.toUpperCase()} · {m.roundLabel}
                    </span>
                    <span className="bg-slate-900 text-white px-2 py-0.5 rounded-md">
                      🏓 {m.tableNo}번 테이블
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 my-2">
                    <div>
                      <div className="font-black text-base text-slate-900">{m.p1Name}</div>
                      <div className="text-xs text-slate-500 font-semibold">{m.p1Sub}</div>
                    </div>
                    <div className="px-3 py-1 rounded-lg bg-slate-100 font-black text-base">
                      {m.scoreSummary}
                    </div>
                    <div className="text-right">
                      <div className="font-black text-base text-slate-900">{m.p2Name}</div>
                      <div className="text-xs text-slate-500 font-semibold">{m.p2Sub}</div>
                    </div>
                  </div>
                  <div className="text-xs font-bold text-slate-500 pt-2 border-t border-slate-100 flex justify-between">
                    <span>⚖️ {m.handicapText}</span>
                    {m.setScores && <span className="text-blue-600">{m.setScores}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 24-Court Live Overview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-black text-slate-800 mb-3">🏓 체육관 24개 탁구대 실시간 현황</h3>
            <div className="grid grid-cols-4 gap-2.5">
              {courts.slice(0, 12).map((c) => (
                <div
                  key={c.tableNo}
                  className={`p-2.5 rounded-xl border text-xs ${
                    c.status === 'calling'
                      ? 'border-amber-400 bg-amber-50'
                      : c.status === 'playing'
                      ? 'border-emerald-300 bg-emerald-50/50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex justify-between font-black text-slate-900 mb-0.5">
                    <span>{c.tableNo}번</span>
                    <span className="text-[11px] text-slate-500">{c.elapsed}</span>
                  </div>
                  <div className="font-semibold text-slate-700 truncate">{c.matchLabel}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
