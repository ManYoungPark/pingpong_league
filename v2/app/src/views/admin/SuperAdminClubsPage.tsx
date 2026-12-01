// v2/app/src/views/admin/SuperAdminClubsPage.tsx
// 최고 관리자 전용 전국 동호회 가입 승인 · 반려 · 임원 PIN 관리 콘솔 (#/super-admin)

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ShieldCheck,
  Lock,
  Check,
  X,
  RefreshCw,
  KeyRound,
  ExternalLink,
  Copy,
  PauseCircle,
} from 'lucide-react';
import {
  listAllClubsForAdmin,
  updateClubApproval,
  type ClubApprovalStatus,
  type ClubDirectoryEntry,
} from '../../core/clubDirectoryRepository';

const SUPER_ADMIN_PIN = '0000';
const SUPER_ADMIN_AUTH_KEY = 'pingpong_v2_super_admin_ok';

export function SuperAdminClubsPage() {
  const [authed, setAuthed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SUPER_ADMIN_AUTH_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinErr, setPinErr] = useState('');

  const [clubs, setClubs] = useState<ClubDirectoryEntry[]>([]);
  const [dbConnected, setDbConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusTab, setStatusTab] = useState<'pending' | 'active' | 'other'>('pending');
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const refresh = async () => {
    setLoading(true);
    const res = await listAllClubsForAdmin();
    setClubs(res.clubs);
    setDbConnected(res.dbConnected);
    const drafts: Record<string, string> = {};
    res.clubs.forEach((c) => {
      drafts[c.slug] = c.officer_pin || '1111';
    });
    setPinDrafts(drafts);
    setLoading(false);
  };

  useEffect(() => {
    if (authed) void refresh();
  }, [authed]);

  const counts = useMemo(
    () => ({
      pending: clubs.filter((c) => c.status === 'pending').length,
      active: clubs.filter((c) => c.status === 'active').length,
      other: clubs.filter((c) => c.status === 'rejected' || c.status === 'suspended').length,
    }),
    [clubs]
  );

  const visibleClubs = useMemo(
    () =>
      clubs.filter((c) =>
        statusTab === 'pending'
          ? c.status === 'pending'
          : statusTab === 'active'
          ? c.status === 'active'
          : c.status === 'rejected' || c.status === 'suspended'
      ),
    [clubs, statusTab]
  );

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === SUPER_ADMIN_PIN) {
      setAuthed(true);
      try {
        sessionStorage.setItem(SUPER_ADMIN_AUTH_KEY, '1');
      } catch {
        // ignore
      }
      setPinErr('');
    } else {
      setPinErr('최고 관리자 PIN이 일치하지 않습니다. (기본 테스트 PIN: 0000)');
    }
  };

  const handleAction = async (
    club: ClubDirectoryEntry,
    nextStatus: ClubApprovalStatus,
    customPin?: string
  ) => {
    const pin = (customPin ?? pinDrafts[club.slug] ?? club.officer_pin).trim();
    if (!/^\d{4,6}$/.test(pin)) {
      alert('임원 PIN은 숫자 4~6자리여야 합니다.');
      return;
    }
    const res = await updateClubApproval(club.slug, {
      status: nextStatus,
      officer_pin: pin,
    });
    if (res.ok) {
      const label =
        nextStatus === 'active'
          ? `✅ [${club.name}] 승인 완료! (임원 PIN: ${pin})`
          : nextStatus === 'rejected'
          ? `❌ [${club.name}] 신청을 반려했습니다.`
          : `⏸️ [${club.name}] 운영을 일시 정지했습니다.`;
      flash(label);
      await refresh();
    } else {
      flash(`⚠️ 처리 실패: ${res.error || '오류'}`);
    }
  };

  const handleSavePinOnly = async (club: ClubDirectoryEntry) => {
    const pin = (pinDrafts[club.slug] || '').trim();
    if (!/^\d{4,6}$/.test(pin)) {
      alert('임원 PIN은 숫자 4~6자리로 입력해 주세요.');
      return;
    }
    const res = await updateClubApproval(club.slug, { officer_pin: pin });
    if (res.ok) {
      flash(`🔑 [${club.name}] 임원 PIN이 ${pin}(으)로 변경되었습니다.`);
      await refresh();
    }
  };

  const copyClubLink = async (slug: string) => {
    const base = window.location.href.split('#')[0];
    const url = `${base}#/club/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      flash(`📋 전용 링크 복사 완료: ${url}`);
    } catch {
      window.prompt('동호회 전용 링크:', url);
    }
  };

  if (!authed) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="bg-white rounded-3xl border border-slate-200 shadow-xl p-6 w-full max-w-xs space-y-4"
        >
          <div className="text-center space-y-1">
            <ShieldCheck className="w-10 h-10 text-indigo-600 mx-auto" />
            <h1 className="text-lg font-black text-slate-900">최고 관리자 승인 콘솔</h1>
            <p className="text-xs font-semibold text-slate-500">
              전국 동호회 가입 승인 및 임원 PIN 관리 (기본 PIN: <b>0000</b>)
            </p>
          </div>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              setPinErr('');
            }}
            placeholder="관리자 PIN 입력 (0000)"
            className="w-full h-11 px-3 rounded-xl border-2 border-slate-300 focus:border-indigo-600 text-center text-lg font-black tracking-widest outline-none"
          />
          {pinErr && <div className="text-xs font-bold text-rose-600 text-center">{pinErr}</div>}
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-black inline-flex items-center justify-center gap-1.5"
          >
            <Lock className="w-4 h-4" /> 관리자 입장
          </button>
          <Link
            to="/clubs"
            className="block text-center text-xs font-bold text-slate-400 hover:text-slate-700"
          >
            ← 전국 동호회 포털로 돌아가기
          </Link>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Link
              to="/clubs"
              className="h-9 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> 동호회 포털
            </Link>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-5 h-5 text-indigo-600" /> 전국 동호회 가입 승인 콘솔
              </h1>
              <p className="text-[11px] font-semibold text-slate-500">
                {dbConnected
                  ? '⚡ Supabase DB (`pingpong_v2.club_directory`) 실시간 연동 중'
                  : '💾 로컬 모드 (`migration_club_portal.sql` 실행 시 전국 DB 연동)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-black text-slate-700 inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> 새로고침
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-4">
        {/* 상태 탭 */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-200/80 p-1.5 rounded-2xl max-w-lg">
          <button
            type="button"
            onClick={() => setStatusTab('pending')}
            className={`py-2 rounded-xl text-xs font-black transition ${
              statusTab === 'pending' ? 'bg-white text-amber-700 shadow' : 'text-slate-600'
            }`}
          >
            ⏳ 승인 대기 ({counts.pending})
          </button>
          <button
            type="button"
            onClick={() => setStatusTab('active')}
            className={`py-2 rounded-xl text-xs font-black transition ${
              statusTab === 'active' ? 'bg-white text-emerald-700 shadow' : 'text-slate-600'
            }`}
          >
            ✅ 운영 중 ({counts.active})
          </button>
          <button
            type="button"
            onClick={() => setStatusTab('other')}
            className={`py-2 rounded-xl text-xs font-black transition ${
              statusTab === 'other' ? 'bg-white text-rose-700 shadow' : 'text-slate-600'
            }`}
          >
            ❌ 반려/정지 ({counts.other})
          </button>
        </div>

        {/* 목록 */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-400">
            불러오는 중...
          </div>
        ) : visibleClubs.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-400">
            해당 상태의 동호회가 없습니다.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleClubs.map((c) => (
              <div
                key={c.slug}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-black text-slate-900">🏠 {c.name}</span>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-indigo-700">
                      #/club/{c.slug}
                    </span>
                    <span className="text-xs font-bold text-slate-500">
                      📍 {c.region} {c.home_gym ? `· ${c.home_gym}` : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600">
                    <span>회장: <b>{c.president_name || '-'}</b></span>
                    <span>부회장: <b>{c.vice_president_name || '-'}</b></span>
                    <span>경기이사: <b>{c.director_name || '-'}</b></span>
                    {c.contact_phone && <span>📞 <b>{c.contact_phone}</b></span>}
                  </div>
                  {c.intro && (
                    <div className="text-xs font-semibold text-slate-500">{c.intro}</div>
                  )}
                </div>

                {/* 우측 승인/PIN 제어 */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
                    <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                    <span className="text-[11px] font-bold text-slate-500">임원 PIN:</span>
                    <input
                      value={pinDrafts[c.slug] ?? c.officer_pin}
                      onChange={(e) =>
                        setPinDrafts((prev) => ({
                          ...prev,
                          [c.slug]: e.target.value.replace(/\D/g, '').slice(0, 6),
                        }))
                      }
                      className="w-16 h-7 px-1.5 rounded border border-slate-300 bg-white font-mono text-xs font-black text-center"
                    />
                    {c.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => void handleSavePinOnly(c)}
                        className="h-7 px-2 rounded bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-black"
                      >
                        저장
                      </button>
                    )}
                  </div>

                  {c.status !== 'active' && (
                    <button
                      type="button"
                      onClick={() => void handleAction(c, 'active')}
                      className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1 shadow-sm"
                    >
                      <Check className="w-3.5 h-3.5" /> 승인하기
                    </button>
                  )}

                  {c.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`[${c.name}] 가입 신청을 반려할까요?`)) {
                          void handleAction(c, 'rejected');
                        }
                      }}
                      className="h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-black inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> 반려
                    </button>
                  )}

                  {c.status === 'active' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void copyClubLink(c.slug)}
                        className="h-9 px-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-black inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" /> 링크 복사
                      </button>
                      <Link
                        to={`/club/${c.slug}`}
                        className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1"
                      >
                        입장 <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                      {c.slug !== 'daedeok-valley' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`[${c.name}] 운영을 일시 정지할까요?`)) {
                              void handleAction(c, 'suspended');
                            }
                          }}
                          className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 text-xs font-bold inline-flex items-center gap-1"
                          title="운영 정지"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900/95 text-white text-xs font-black shadow-2xl border border-slate-700">
          {toast}
        </div>
      )}
    </div>
  );
}
