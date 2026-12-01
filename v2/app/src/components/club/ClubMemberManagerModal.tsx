// v2/app/src/components/club/ClubMemberManagerModal.tsx
// 동호회별 독립 회원 명단 & 자체 부수 DB 관리 모달
// 기존 index.html / supabase_live.js의 [👥 회원·부수 관리] 모달 100% 계승 + 멀티 동호회(club_slug) 격리

import { useMemo, useState } from 'react';
import { X, Users, Plus, Search, Pause, Play, Trash2, Database, HardDrive, AlertTriangle } from 'lucide-react';
import { CLUB_GRADE_OPTIONS, type ClubMember } from '../../core/engine/clubLeagueEngine';

/** 동명이인 등록 시 중복되지 않는 구분자 추천 (예: 김진수 -> 김진수B -> 김진수C ...) */
function suggestDisambiguatedName(baseName: string, existingNames: Set<string>): string {
  const letters = 'BCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const ch of letters) {
    const candidate = `${baseName}${ch}`;
    if (!existingNames.has(candidate)) return candidate;
  }
  let n = 2;
  while (existingNames.has(`${baseName}${n}`)) n += 1;
  return `${baseName}${n}`;
}

interface ClubMemberManagerModalProps {
  open: boolean;
  clubSlug: string;
  clubName: string;
  members: ClubMember[];
  rosterDbConnected: boolean;
  isOfficer: boolean;
  onClose: () => void;
  onAddMember: (name: string, grade: string) => void;
  onUpdateGrade: (memberId: string, newGrade: string) => void;
  onToggleActive: (memberId: string) => void;
  onDeleteMember: (memberId: string) => void;
}

export function ClubMemberManagerModal({
  open,
  clubSlug,
  clubName,
  members,
  rosterDbConnected,
  isOfficer,
  onClose,
  onAddMember,
  onUpdateGrade,
  onToggleActive,
  onDeleteMember,
}: ClubMemberManagerModalProps) {
  const [tab, setTab] = useState<'active' | 'inactive'>('active');
  const [newName, setNewName] = useState('');
  const [newGrade, setNewGrade] = useState('5부');
  const [searchQ, setSearchQ] = useState('');

  const { activeList, inactiveList, filtered, existingNames } = useMemo(() => {
    const sorted = [...members].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const active = sorted.filter((m) => m.active);
    const inactive = sorted.filter((m) => !m.active);
    const base = tab === 'active' ? active : inactive;
    const q = searchQ.trim().toLowerCase();
    return {
      activeList: active,
      inactiveList: inactive,
      filtered: q ? base.filter((m) => m.name.toLowerCase().includes(q)) : base,
      existingNames: new Set(members.map((m) => m.name)),
    };
  }, [members, tab, searchQ]);

  const trimmedNewName = newName.trim();
  const duplicateMember = useMemo(
    () => (trimmedNewName ? members.find((m) => m.name === trimmedNewName) ?? null : null),
    [members, trimmedNewName]
  );
  const suggestedName = useMemo(
    () => (duplicateMember ? suggestDisambiguatedName(trimmedNewName, existingNames) : ''),
    [duplicateMember, trimmedNewName, existingNames]
  );

  if (!open) return null;

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedNewName) return;
    if (duplicateMember) return;
    onAddMember(trimmedNewName, newGrade);
    setNewName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-indigo-50 to-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2 truncate">
              <Users className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>{clubName} · 회원 명단 & 부수 관리</span>
            </h3>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] font-bold text-slate-500">
              {rosterDbConnected ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <Database className="w-3 h-3" /> Supabase DB 연결됨 (`{clubSlug}` 독립 관리 · 전 기기 즉시 반영)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <HardDrive className="w-3 h-3" /> 로컬 저장소 저장 중 (`club_roster` SQL 실행 시 전 기기 DB 동기화)
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-black text-slate-700 inline-flex items-center gap-1 shrink-0"
          >
            닫기 <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 탭: 활동 회원 vs 쉬는 회원 */}
        <div className="px-5 pt-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-3.5 py-2 rounded-t-xl text-xs font-black border border-b-0 flex items-center gap-1.5 transition ${
              tab === 'active'
                ? 'bg-white text-slate-900 border-slate-300 -mb-px'
                : 'bg-transparent text-slate-500 border-transparent hover:text-slate-700'
            }`}
          >
            <span>🟢 활동 회원</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black">
              {activeList.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('inactive')}
            className={`px-3.5 py-2 rounded-t-xl text-xs font-black border border-b-0 flex items-center gap-1.5 transition ${
              tab === 'inactive'
                ? 'bg-white text-slate-900 border-slate-300 -mb-px'
                : 'bg-transparent text-slate-500 border-transparent hover:text-slate-700'
            }`}
          >
            <span>
              ⏸️ 쉬는 회원<span className="hidden sm:inline"> (출장/휴면)</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[11px] font-black">
              {inactiveList.length}
            </span>
          </button>
        </div>

        {/* 신규 회원 추가 + 검색 바 */}
        <div className="px-5 py-3 bg-white border-b border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {isOfficer ? (
              <form onSubmit={handleSubmitAdd} className="flex flex-wrap items-center gap-1.5 flex-1">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="신규 회원 이름 입력 (동명이인은 예: 김진수B)"
                  className={`h-9 px-3 rounded-lg border text-xs font-bold flex-1 min-w-[140px] outline-none transition ${
                    duplicateMember
                      ? 'border-amber-400 bg-amber-50/50 focus:border-amber-500'
                      : 'border-slate-300 focus:border-indigo-600'
                  }`}
                />
                <select
                  value={newGrade}
                  onChange={(e) => setNewGrade(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-extrabold bg-white"
                >
                  {CLUB_GRADE_OPTIONS.map((g) => (
                    <option key={g.label} value={g.label}>
                      {g.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!trimmedNewName || Boolean(duplicateMember)}
                  className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-black inline-flex items-center gap-1 shrink-0 transition"
                >
                  <Plus className="w-3.5 h-3.5" /> 회원 추가
                </button>
              </form>
            ) : (
              <div className="text-xs font-bold text-amber-700 flex-1">
                🔒 임원(회장·부회장·경기이사) 인증 후 회원을 추가·수정할 수 있습니다.
              </div>
            )}

            <div className="relative w-full sm:w-44">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="이름 검색..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 text-xs font-bold outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          {isOfficer && duplicateMember && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-amber-900 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  이미 <strong>{duplicateMember.name}</strong> ({duplicateMember.grade}
                  {duplicateMember.active ? '' : ' · 쉬는 회원'}) 회원이 있습니다. 동명이인은 구분자(예: <strong>{suggestedName}</strong>, {trimmedNewName}(82))를 붙여 등록해 주세요.
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onAddMember(suggestedName, newGrade);
                    setNewName('');
                  }}
                  className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black transition"
                >
                  ✨ {suggestedName}({newGrade}) 바로 추가
                </button>
                <button
                  type="button"
                  onClick={() => setNewName(suggestedName)}
                  className="h-7 px-2 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-[11px] font-bold transition"
                >
                  이름 수정
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 회원 카드 그리드 */}
        <div className="p-4 overflow-y-auto flex-1 bg-slate-50/40">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-xs font-bold text-slate-400">
              {tab === 'active'
                ? '표시할 활동 회원이 없습니다.'
                : '쉬는(출장/휴면) 회원이 없습니다.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filtered.map((m) => (
                <div
                  key={m.id}
                  className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                    m.active
                      ? 'bg-white border-slate-200 shadow-2xs'
                      : 'bg-slate-50 border-dashed border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className={`text-sm font-black truncate ${
                        m.active ? 'text-slate-900' : 'text-slate-600 line-through'
                      }`}
                      title={m.name}
                    >
                      {m.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isOfficer ? (
                      <>
                        <select
                          value={m.grade}
                          onChange={(e) => onUpdateGrade(m.id, e.target.value)}
                          className="h-7 px-1.5 rounded-md border border-slate-300 bg-white text-[11px] font-extrabold text-blue-700"
                          title="부수 변경"
                        >
                          {CLUB_GRADE_OPTIONS.map((g) => (
                            <option key={g.label} value={g.label}>
                              {g.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const ok = window.confirm(
                              m.active
                                ? `[${m.name}] 회원을 '쉬는 회원(출장/휴면)'으로 전환할까요?`
                                : `[${m.name}] 회원을 '활동 회원'으로 복귀시킬까요?`
                            );
                            if (ok) onToggleActive(m.id);
                          }}
                          className={`h-7 px-1.5 rounded-md border text-[10px] font-black inline-flex items-center gap-0.5 transition ${
                            m.active
                              ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                          title={m.active ? '장기출장/휴면으로 전환' : '활동 회원으로 복귀'}
                        >
                          {m.active ? (
                            <>
                              쉬기 <Pause className="w-2.5 h-2.5" />
                            </>
                          ) : (
                            <>
                              복귀 <Play className="w-2.5 h-2.5" />
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                `[${m.name}] 회원을 ${clubName} 명단에서 영구 삭제할까요?`
                              )
                            ) {
                              onDeleteMember(m.id);
                            }
                          }}
                          className="h-7 w-7 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center transition"
                          title={`${m.name} 회원 삭제`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] font-extrabold text-blue-700 px-1.5 py-0.5 rounded bg-blue-50">
                        {m.grade}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
