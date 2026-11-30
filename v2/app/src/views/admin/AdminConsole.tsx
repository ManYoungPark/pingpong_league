import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Camera, Search, Bell, CheckCircle2, ArrowLeft, ExternalLink } from 'lucide-react';
import { usePortal } from '../../core/PortalContext';

export function AdminConsole() {
  const { adminEntries, scoresheets, courts, approveScoresheet, callCourt, markEntryVerified } = usePortal();
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(true); // 데모 편의를 위해 기본 열림 (잠금 버튼 제공)
  const [adminTab, setAdminTab] = useState<'scoresheets' | 'screening' | 'courts'>('scoresheets');

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl">
          <h1 className="text-lg font-black text-slate-900 mb-1">🔐 관리자(본부석·총무) 인증</h1>
          <p className="text-xs text-slate-500 font-semibold mb-4">기본 PIN: 1111</p>
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN 4자리"
            className="w-full h-11 px-3 rounded-xl border border-slate-300 text-base font-bold mb-3"
          />
          <button
            onClick={() => {
              if (pin === '1111') setUnlocked(true);
            }}
            className="w-full h-11 rounded-xl bg-blue-600 text-white font-black"
          >
            입장하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="p-2 rounded-lg bg-white/10 hover:bg-white/20">
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h1 className="text-lg font-black">본부석 · 총무 전용 관제 콘솔 (/admin)</h1>
              </div>
              <p className="text-xs text-slate-400 font-semibold">
                일반 사용자 화면과 완전 분리 · AI 기록지 검수 · 🟢/🟡/🔴 백그라운드 부수 검증 · 탁구대 관제
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/tv/yuseong-15"
              className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-black"
            >
              📺 TV 전광판 열기
            </Link>
            <button
              onClick={() => setUnlocked(false)}
              className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-bold"
            >
              🔒 잠금
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {/* Admin Navigation Pills */}
        <div className="flex flex-wrap gap-2 mb-5">
          <button
            onClick={() => setAdminTab('scoresheets')}
            className={`px-4 py-2.5 rounded-xl text-sm font-black inline-flex items-center gap-2 ${
              adminTab === 'scoresheets' ? 'bg-blue-600 text-white shadow' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <Camera className="w-4 h-4" /> 📸 AI 기록지 검수함 ({scoresheets.filter((s) => s.status === 'pending').length})
          </button>
          <button
            onClick={() => setAdminTab('screening')}
            className={`px-4 py-2.5 rounded-xl text-sm font-black inline-flex items-center gap-2 ${
              adminTab === 'screening' ? 'bg-blue-600 text-white shadow' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <Search className="w-4 h-4" /> 🛡️ 백그라운드 부수 검증 ({adminEntries.filter((e) => e.screeningFlag !== 'green').length})
          </button>
          <button
            onClick={() => setAdminTab('courts')}
            className={`px-4 py-2.5 rounded-xl text-sm font-black inline-flex items-center gap-2 ${
              adminTab === 'courts' ? 'bg-blue-600 text-white shadow' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <Bell className="w-4 h-4" /> 🏓 24개 탁구대 배정·호출
          </button>
        </div>

        {/* 1. AI Scoresheet Approval Inbox */}
        {adminTab === 'scoresheets' && (
          <div className="grid md:grid-cols-2 gap-4">
            {scoresheets.map((s) => (
              <div key={s.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex justify-between items-center mb-2">
                  <span className="bg-slate-900 text-white text-xs font-black px-2.5 py-1 rounded-md">
                    🏓 {s.tableNo}번 테이블
                  </span>
                  <span className="text-xs font-bold text-slate-400">{s.uploadedAt}</span>
                </div>
                <h3 className="text-base font-black text-slate-900 mb-2">{s.matchTitle}</h3>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs font-bold text-slate-800 space-y-1 mb-4">
                  <div>• Vision AI 세트 판독: <span className="text-blue-700">{s.parsedSets}</span></div>
                  <div>• 최종 스코어: <span className="text-emerald-700 text-sm font-black">{s.parsedFinal}</span></div>
                  <div>
                    • 자동 검증: {s.omrMatched ? '✅ OMR 일치' : '⚠️ 불일치'} · {s.signaturesOk ? '✅ 승자/패자 서명 확인' : '⚠️ 서명 누락'}
                  </div>
                </div>
                {s.status === 'pending' ? (
                  <button
                    onClick={() => approveScoresheet(s.id)}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> 원클릭 승인 & 대진표 즉시 반영
                  </button>
                ) : (
                  <div className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-500 font-black text-sm text-center">
                    ✅ 승인 완료 (대진표 반영됨)
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 2. Silent Background Sandbagging & Multi-Region Screening */}
        {adminTab === 'screening' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
              💡 참가자에게는 복잡한 증빙을 요구하지 않고, 운영진 화면에서만 🟢 이력일치 / 🟡 타지역·다중부수 / 🔴 번호변경·하향의심을 자동 분류합니다.
            </div>
            <div className="divide-y divide-slate-200">
              {adminEntries.map((e) => (
                <div key={e.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                          e.screeningFlag === 'green'
                            ? 'bg-emerald-100 text-emerald-800'
                            : e.screeningFlag === 'yellow'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {e.screeningFlag === 'green' ? '🟢 정상' : e.screeningFlag === 'yellow' ? '🟡 타지역 확인' : '🔴 하향·중복 의심'}
                      </span>
                      <span className="font-black text-base text-slate-900">
                        {e.playerName} ({e.birthYear}년생)
                      </span>
                      <span className="text-xs font-bold text-slate-500">팀명: {e.displayTeamName}</span>
                    </div>
                    <div className="text-xs font-bold text-slate-700">
                      신청: {e.appliedRegion} {e.appliedGrade} · 참고 이력: {e.otherGrades.join(', ')}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 mt-0.5">{e.screeningNote}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(`${e.playerName} ${e.appliedRegion} 탁구`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-extrabold text-slate-700 inline-flex items-center gap-1 hover:bg-slate-50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> 1초 외부 검색
                    </a>
                    {e.screeningFlag !== 'green' && (
                      <button
                        onClick={() => markEntryVerified(e.id)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-extrabold"
                      >
                        검토 확정
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. Court Dispatch Grid */}
        {adminTab === 'courts' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {courts.map((c) => (
              <div
                key={c.tableNo}
                className={`p-3.5 rounded-xl border-2 ${
                  c.status === 'free'
                    ? 'border-blue-300 bg-blue-50/40'
                    : c.status === 'calling'
                    ? 'border-amber-400 bg-amber-50'
                    : 'border-emerald-300 bg-white'
                }`}
              >
                <div className="flex justify-between items-center font-black text-sm mb-1">
                  <span>{c.tableNo}번 테이블</span>
                  <span className="text-xs text-slate-500">{c.elapsed}</span>
                </div>
                <div className="text-xs font-semibold text-slate-700 mb-2.5 min-h-[32px]">{c.matchLabel}</div>
                {c.status === 'free' && (
                  <button
                    onClick={() => callCourt(c.tableNo)}
                    className="w-full py-1.5 rounded-lg bg-blue-600 text-white text-xs font-black"
                  >
                    🔔 다음 경기 호출
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
