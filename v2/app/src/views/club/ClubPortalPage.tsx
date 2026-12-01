// v2/app/src/views/club/ClubPortalPage.tsx
// 전국 동호회 리그 포털 (#/clubs) & 신규 동호회 가입 신청 (#/clubs/apply)

import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  MapPin,
  Search,
  ShieldCheck,
  UserPlus,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Sparkles,
} from 'lucide-react';
import {
  listActiveClubs,
  normalizeClubSlug,
  submitClubApplication,
  type ClubDirectoryEntry,
} from '../../core/clubDirectoryRepository';

const REGION_PRESETS = [
  '전체',
  '서울',
  '경기',
  '인천',
  '대전',
  '세종',
  '충남',
  '충북',
  '대구',
  '부산',
  '광주',
  '울산',
  '강원',
  '경북',
  '경남',
  '전북',
  '전남',
  '제주',
];

export function ClubPortalPage() {
  const location = useLocation();
  const initialTab = location.pathname.includes('/apply') ? 'apply' : 'list';
  const [tab, setTab] = useState<'list' | 'apply'>(initialTab);

  useEffect(() => {
    setTab(location.pathname.includes('/apply') ? 'apply' : 'list');
  }, [location.pathname]);

  const [clubs, setClubs] = useState<ClubDirectoryEntry[]>([]);
  const [dbConnected, setDbConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [regionFilter, setRegionFilter] = useState('전체');
  const [searchQ, setSearchQ] = useState('');

  // 가입 신청 폼 상태
  const [name, setName] = useState('');
  const [region, setRegion] = useState('대전 유성구');
  const [homeGym, setHomeGym] = useState('');
  const [intro, setIntro] = useState('');
  const [presidentName, setPresidentName] = useState('');
  const [vicePresidentName, setVicePresidentName] = useState('');
  const [directorName, setDirectorName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [slugInput, setSlugInput] = useState('');
  const [officerPin, setOfficerPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedSlug, setSubmittedSlug] = useState<string | null>(null);

  const loadClubs = async () => {
    setLoading(true);
    const res = await listActiveClubs();
    setClubs(res.clubs);
    setDbConnected(res.dbConnected);
    setLoading(false);
  };

  useEffect(() => {
    void loadClubs();
  }, []);

  const filteredClubs = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return clubs.filter((c) => {
      if (regionFilter !== '전체' && !c.region.includes(regionFilter)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q) ||
        c.home_gym.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q)
      );
    });
  }, [clubs, regionFilter, searchQ]);

  const cleanSlugPreview = normalizeClubSlug(slugInput);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    const res = await submitClubApplication({
      slug: slugInput,
      name,
      region,
      home_gym: homeGym,
      intro,
      president_name: presidentName,
      vice_president_name: vicePresidentName,
      director_name: directorName,
      contact_phone: contactPhone,
      officer_pin: officerPin,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error || '가입 신청 중 오류가 발생했습니다.');
      return;
    }
    setSubmittedSlug(cleanSlugPreview);
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-4 py-3">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="h-9 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> 오픈대회
            </Link>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900">
                🏓 전국 동호회 리그 포털
              </h1>
              <p className="text-[11px] font-semibold text-slate-500">
                동호회 자체 부수 · 출석·화투 조편성 · 상·하위부 본선 · 역대 대시보드 독립 운영
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                dbConnected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
            >
              {dbConnected ? '☁️ DB 연동' : '💾 로컬 모드'}
            </span>
            <Link
              to="/super-admin"
              className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" /> 관리자 승인 콘솔
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3 sm:px-4 pt-5 space-y-5">
        {/* 2탭 전환 */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-200/80 p-1.5 rounded-2xl max-w-md mx-auto">
          <button
            type="button"
            onClick={() => {
              setTab('list');
              setSubmittedSlug(null);
            }}
            className={`py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
              tab === 'list' ? 'bg-white text-indigo-700 shadow' : 'text-slate-600'
            }`}
          >
            <Building2 className="w-4 h-4" /> 운영 중인 동호회 ({clubs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('apply')}
            className={`py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
              tab === 'apply' ? 'bg-white text-emerald-700 shadow' : 'text-slate-600'
            }`}
          >
            <UserPlus className="w-4 h-4" /> 신규 동호회 가입 신청
          </button>
        </div>

        {/* =============================================================== */}
        {/* TAB 1: 승인된 동호회 목록 & 바로 입장 */}
        {/* =============================================================== */}
        {tab === 'list' && (
          <div className="space-y-4">
            {/* 검색 & 지역 필터 */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="동호회명, 활동지역, 구장명으로 검색..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold outline-none focus:border-indigo-600"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {REGION_PRESETS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRegionFilter(r)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-black border transition ${
                      regionFilter === r
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* 동호회 카드 목록 */}
            {loading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-400">
                동호회 목록을 불러오는 중입니다...
              </div>
            ) : filteredClubs.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
                <div className="text-sm font-black text-slate-700">
                  조건에 맞는 승인된 동호회가 아직 없습니다.
                </div>
                <button
                  type="button"
                  onClick={() => setTab('apply')}
                  className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-4 h-4" /> 우리 동호회 무료 가입 신청하기
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredClubs.map((c) => (
                  <div
                    key={c.slug}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-indigo-300 transition flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-black text-slate-900">🏠 {c.name}</h2>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          승인 운영 중
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-indigo-500" /> {c.region || '전국'}
                        </span>
                        {c.home_gym && <span>· 🏓 {c.home_gym}</span>}
                      </div>
                      {c.intro && (
                        <p className="text-xs font-semibold text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                          {c.intro}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-[11px] font-mono font-bold text-slate-400">
                        #/club/{c.slug}
                      </span>
                      <Link
                        to={`/club/${c.slug}`}
                        className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition"
                      >
                        리그 보드 입장 <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 하단 신규 가입 유도 배너 */}
            <div className="rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-700 text-white p-5 flex flex-wrap items-center justify-between gap-3 shadow-md">
              <div className="space-y-1">
                <div className="text-sm sm:text-base font-black flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-300" /> 우리 동호회도 자체 리그전 시스템을 쓰고 싶다면?
                </div>
                <p className="text-xs font-semibold text-indigo-100">
                  동호회명·활동지역·임원진 정보만 신청하면 관리자 승인 후 전용 URL과 임원 PIN이 즉시 열립니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('apply')}
                className="h-10 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black shrink-0 shadow"
              >
                + 동호회 가입 신청하기
              </button>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 2: 신규 동호회 가입 신청 폼 */}
        {/* =============================================================== */}
        {tab === 'apply' && (
          <div className="max-w-2xl mx-auto">
            {submittedSlug ? (
              <div className="bg-white rounded-3xl border-2 border-emerald-300 p-8 shadow-sm text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <h2 className="text-lg font-black text-slate-900">
                  동호회 가입 신청이 접수되었습니다!
                </h2>
                <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed">
                  최고 관리자가 신청 내용을 확인하고 승인하면 아래 전용 주소에서
                  <br />
                  회장·부회장·경기이사님께서 설정하신 임원 PIN으로 바로 리그전을 운영하실 수 있습니다.
                </p>
                <div className="inline-block px-4 py-2 rounded-xl bg-slate-100 border border-slate-200 font-mono text-xs font-black text-indigo-700">
                  전용 주소 예정: #/club/{submittedSlug}
                </div>
                <div className="pt-2 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedSlug(null);
                      setTab('list');
                    }}
                    className="h-10 px-5 rounded-xl bg-slate-900 text-white text-xs font-black"
                  >
                    동호회 목록으로
                  </button>
                  <Link
                    to="/super-admin"
                    className="h-10 px-5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-black inline-flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> 관리자 승인 화면 확인
                  </Link>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4"
              >
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="text-base sm:text-lg font-black text-slate-900">
                    📝 신규 동호회 가입 신청
                  </h2>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    승인 후 다른 동호회와 100% 분리된 회원 명단 · 자체 부수 · 리그전 · 대시보드가 제공됩니다.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      동호회명 <span className="text-rose-500">*</span>
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="예: 탄방TTC 탁구동호회"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      활동지역 <span className="text-rose-500">*</span>
                    </label>
                    <input
                      required
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      placeholder="예: 대전 서구 / 서울 강남구"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      주 활동 구장
                    </label>
                    <input
                      value={homeGym}
                      onChange={(e) => setHomeGym(e.target.value)}
                      placeholder="예: 탄방 탁구클럽"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      신청자 연락처 (승인 확인용 · 비공개)
                    </label>
                    <input
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="예: 010-1234-5678"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-700 mb-1">
                    동호회 소개 · 정기리그 일정
                  </label>
                  <input
                    value={intro}
                    onChange={(e) => setIntro(e.target.value)}
                    placeholder="예: 매주 수·금 오후 7시 정기 리그전 및 월례대회 운영"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">회장 성함</label>
                    <input
                      value={presidentName}
                      onChange={(e) => setPresidentName(e.target.value)}
                      placeholder="홍길동"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">부회장 성함</label>
                    <input
                      value={vicePresidentName}
                      onChange={(e) => setVicePresidentName(e.target.value)}
                      placeholder="김철수"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">경기이사 성함</label>
                    <input
                      value={directorName}
                      onChange={(e) => setDirectorName(e.target.value)}
                      placeholder="이영희"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      희망 전용 주소 (영문·숫자·하이픈) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      required
                      value={slugInput}
                      onChange={(e) => setSlugInput(e.target.value)}
                      placeholder="예: tanbang-ttc"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm font-bold outline-none focus:border-indigo-600"
                    />
                    <div className="text-[11px] font-mono font-bold text-indigo-600 mt-1">
                      예상 링크: #/club/{cleanSlugPreview || 'your-club'}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      <KeyRound className="w-3.5 h-3.5 inline text-amber-500 mr-1" />
                      임원 전용 PIN (숫자 4~6자리) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      required
                      inputMode="numeric"
                      maxLength={6}
                      value={officerPin}
                      onChange={(e) => setOfficerPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="예: 2580"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm font-black tracking-widest outline-none focus:border-indigo-600"
                    />
                    <div className="text-[11px] font-semibold text-slate-400 mt-1">
                      회장·부회장·경기이사가 리그전·부수를 수정할 때 사용합니다.
                    </div>
                  </div>
                </div>

                {formError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-black text-rose-700">
                    ⚠️ {formError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow transition disabled:opacity-60"
                >
                  {submitting ? '신청 접수 중...' : '✅ 동호회 가입 신청 제출하기'}
                </button>
              </form>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
