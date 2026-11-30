import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Star, Trophy, Tv, ShieldCheck, ClipboardList, Home, UserCheck } from 'lucide-react';
import { usePortal } from '../../core/PortalContext';

export function MobilePortal() {
  const { tournaments, players, matches, pinnedPlayerId, setPinnedPlayerId, showToast } = usePortal();
  const [tab, setTab] = useState<'home' | 'search' | 'my' | 'register'>('home');
  const [filter, setFilter] = useState<'live' | 'open' | 'finished'>('live');
  const [query, setQuery] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<'singles' | 'doubles' | 'team'>('singles');

  const pinned = players.find((p) => p.id === pinnedPlayerId) || players[0];
  const filteredTourneys = tournaments.filter((t) => t.status === filter);
  const filteredPlayers = query.trim()
    ? players.filter(
        (p) =>
          p.name.includes(query.trim()) ||
          p.clubName.includes(query.trim()) ||
          p.regionGrades.some((g) => g.region.includes(query.trim()))
      )
    : players;

  return (
    <div className="min-h-screen bg-slate-100 pb-24 max-w-md mx-auto shadow-sm">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-lg font-black tracking-tight text-slate-900">🏓 핑퐁라이브</span>
            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-blue-50 text-blue-600">
              MOBILE
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              to="/tv/yuseong-15"
              className="inline-flex items-center gap-1 bg-slate-900 text-white text-xs font-bold px-2.5 py-1.5 rounded-lg"
            >
              <Tv className="w-3.5 h-3.5" /> 전광판
            </Link>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1 bg-blue-600 text-white text-xs font-bold px-2.5 py-1.5 rounded-lg"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> 관리자
            </Link>
          </div>
        </div>

        {/* Global Instant Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value.trim()) setTab('search');
            }}
            placeholder="이름, 동호회, 지역(서울·구미) 검색…"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 bg-slate-50 text-[15px] font-semibold focus:bg-white focus:border-blue-600 outline-none"
          />
        </div>
      </header>

      <main className="p-3.5 space-y-3.5">
        {tab === 'home' && (
          <>
            {/* Pinned My Match Card */}
            {pinned && (
              <div className="rounded-2xl bg-gradient-to-br from-blue-900 to-blue-600 text-white p-4 shadow-lg">
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="inline-flex items-center gap-1.5 bg-white/20 px-2.5 py-0.5 rounded-full">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    ⭐ 내 경기 고정 · {pinned.name} ({pinned.clubName})
                  </span>
                  <span className="opacity-85">LIVE</span>
                </div>
                <div className="text-lg font-black mb-0.5">
                  {pinned.liveStatus === 'calling'
                    ? `🔔 지금 ${pinned.tableNo}번 테이블 호출 중!`
                    : `🏓 ${pinned.tableNo ?? '-'}번 테이블 · ${pinned.currentEvent}`}
                </div>
                <div className="text-sm text-blue-100 font-medium">
                  {pinned.nextMatch} ({pinned.handicap})
                </div>
              </div>
            )}

            {/* Status Tabs */}
            <div className="grid grid-cols-3 gap-1 bg-slate-200 p-1 rounded-xl">
              {(
                [
                  ['live', '🔴 진행 중'],
                  ['open', '🗓️ 접수 중'],
                  ['finished', '📚 역대 기록'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setFilter(k)}
                  className={`py-2 rounded-lg text-sm font-extrabold transition ${
                    filter === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Tournament Cards */}
            <div className="space-y-3">
              {filteredTourneys.map((t) => (
                <div key={t.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                  <div className="flex items-center gap-1.5 mb-2">
                    <span
                      className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                        t.status === 'live'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : t.status === 'open'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {t.status === 'live' ? '● LIVE' : t.status === 'open' ? '접수 중' : '종료'}
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {t.type === 'club_league' ? '동호회 리그 (자체부수)' : '시·구 오픈대회'}
                    </span>
                  </div>
                  <h3 className="text-base font-black text-slate-900 mb-1">{t.title}</h3>
                  <div className="text-xs font-semibold text-slate-500 flex flex-wrap gap-2.5 mb-2.5">
                    <span>📅 {t.matchDate}</span>
                    <span>📍 {t.location}</span>
                    <span>👥 {t.participants}명</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mb-1.5">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${t.progressPct}%` }}
                    />
                  </div>
                  <div className="text-xs font-bold text-slate-700 flex justify-between">
                    <span>{t.summaryText || t.progressLabel}</span>
                    {t.status === 'live' && (
                      <span className="text-emerald-600">
                        {t.tablesActive}/{t.tablesCount}대
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Live Match Quick Preview (Vertical Cards) */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-black text-slate-800">🏓 실시간 주요 경기 (유성구청장배)</h2>
                <div className="flex gap-1">
                  {(['singles', 'doubles', 'team'] as const).map((ev) => (
                    <button
                      key={ev}
                      onClick={() => setSelectedEvent(ev)}
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-full border ${
                        selectedEvent === ev
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {ev === 'singles' ? '단식' : ev === 'doubles' ? '복식' : '단체전'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2.5">
                {matches
                  .filter((m) => m.eventType === selectedEvent)
                  .map((m) => (
                    <div
                      key={m.id}
                      className={`bg-white rounded-xl border-2 p-3.5 shadow-sm ${
                        m.status === 'calling'
                          ? 'border-amber-400 bg-amber-50/30'
                          : m.status === 'playing'
                          ? 'border-emerald-400'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex justify-between items-center text-xs font-extrabold mb-2">
                        <span className="text-slate-600">{m.roundLabel}</span>
                        {m.tableNo && (
                          <span className="bg-slate-900 text-white px-2 py-0.5 rounded-md">
                            🏓 {m.tableNo}번 테이블
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <div>
                          <div className={`text-[15px] font-black ${m.winnerSide === 1 ? 'text-blue-600' : ''}`}>
                            {m.p1Name}
                          </div>
                          <div className="text-xs text-slate-500 font-semibold">{m.p1Sub}</div>
                        </div>
                        <div className="px-3 py-1 rounded-lg bg-slate-100 text-sm font-black text-center min-w-[70px]">
                          {m.scoreSummary}
                        </div>
                        <div className="text-right">
                          <div className={`text-[15px] font-black ${m.winnerSide === 2 ? 'text-blue-600' : ''}`}>
                            {m.p2Name}
                          </div>
                          <div className="text-xs text-slate-500 font-semibold">{m.p2Sub}</div>
                        </div>
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-dashed border-slate-200 flex justify-between items-center text-xs font-bold text-slate-500">
                        <span>⚖️ {m.handicapText}</span>
                        <span>{m.proofUploaded ? '🖼️ 증빙 기록지 보관됨' : m.status === 'done' ? '✅ 확정' : '진행/대기'}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </>
        )}

        {(tab === 'search' || tab === 'my') && (
          <div className="space-y-3">
            <h2 className="text-base font-black text-slate-900">
              {tab === 'my' ? '⭐ 내 경기 & 소속 선수 현황' : `🔍 검색 결과 (${filteredPlayers.length}명)`}
            </h2>
            {filteredPlayers.map((p) => (
              <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <div className="text-base font-black text-slate-900">
                      {p.name}{' '}
                      <span className="text-xs font-bold text-slate-500">
                        {p.birthYear ? `${String(p.birthYear).slice(2)}년생` : ''} · {p.clubName}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {p.clubGrade && (
                        <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {p.clubGrade}
                        </span>
                      )}
                      {p.regionGrades.map((g, i) => (
                        <span
                          key={i}
                          className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700"
                        >
                          {g.region} {g.gradeLabel}
                        </span>
                      ))}
                      <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                        ELO {p.openElo}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => setPinnedPlayerId(p.id)}
                    className={`text-xs font-extrabold px-2.5 py-1 rounded-full border ${
                      p.id === pinnedPlayerId
                        ? 'bg-amber-50 border-amber-400 text-amber-700'
                        : 'bg-white border-slate-300 text-slate-600'
                    }`}
                  >
                    {p.id === pinnedPlayerId ? '⭐ 고정됨' : '☆ 고정'}
                  </button>
                </div>
                <div className="text-xs font-bold bg-slate-50 rounded-lg p-2.5 text-slate-800">
                  {p.tableNo ? `🏓 ${p.tableNo}번 테이블 · ` : ''}
                  {p.currentEvent} ({p.nextMatch})
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'register' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
            <h2 className="text-base font-black text-slate-900">📝 10초 초간단 참가 신청</h2>
            <p className="text-xs font-semibold text-slate-500">
              복잡한 증빙 업로드 없이 5칸만 입력하면 즉시 접수됩니다. (부수 검증은 뒤에서 운영진 화면만 조용히 처리)
            </p>
            <input className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-semibold" placeholder="이름 (예: 홍길동)" />
            <div className="grid grid-cols-2 gap-2">
              <input className="h-11 px-3 rounded-xl border border-slate-300 text-sm font-semibold" placeholder="출생연도 (예: 1982)" />
              <input className="h-11 px-3 rounded-xl border border-slate-300 text-sm font-semibold" placeholder="휴대폰 뒷 4자리" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input className="h-11 px-3 rounded-xl border border-slate-300 text-sm font-semibold" placeholder="팀명 (자유 입력)" defaultValue="대전 번개팀" />
              <select className="h-11 px-3 rounded-xl border border-slate-300 text-sm font-semibold bg-white">
                <option>대전 · 4부</option>
                <option>서울 · 5부</option>
                <option>경북-구미 · 4부</option>
              </select>
            </div>
            <button
              onClick={() => showToast('✅ 10초 참가 접수 완료! 운영진 화면에 자동 등록되었습니다.')}
              className="w-full h-12 rounded-xl bg-blue-600 text-white font-black text-base"
            >
              ✅ 참가 신청 완료
            </button>
          </div>
        )}
      </main>

      {/* Bottom Mobile Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-40">
        <div className="max-w-md mx-auto grid grid-cols-4">
          {(
            [
              ['home', '대회 홈', Home],
              ['search', '검색', Search],
              ['my', '내 경기', Star],
              ['register', '참가신청', ClipboardList],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`py-2.5 flex flex-col items-center gap-0.5 text-[11px] font-extrabold ${
                tab === id ? 'text-blue-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
