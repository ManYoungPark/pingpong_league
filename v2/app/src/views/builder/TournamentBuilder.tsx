// v2/app/src/views/builder/TournamentBuilder.tsx
// 관리자 대회 개설 마법사 (1. 자유 부문 설계 -> 2. 웹 참가 접수 -> 3. 3인 1조 자동 조편성 & 보드 실행)

import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Zap,
  Rocket,
  CheckCircle2,
  Users,
  Settings2,
  Shuffle,
  Printer,
  ArrowUp,
  ArrowDown,
  GripVertical,
} from 'lucide-react';
import {
  autoAssignGroups,
  convertDraftToDataset,
  CUSTOM_DATASET_STORAGE_KEY,
  generateSampleApplicantsForDivision,
  TOURNAMENT_PRESETS,
  type BuilderEventType,
  type BuilderGender,
  type CustomDivisionConfig,
  type CustomTournamentDraft,
  type RegisteredApplicant,
} from '../../core/engine/autoDraw';
import {
  printClubCheckinList,
  printGroupScoresheets,
  printMainBracketWallSheet,
  type PrintMatchFormat,
} from '../../core/printHardcopy';
import { generateBoardSlug, saveBoardToDb } from '../../core/boardRepository';

export function TournamentBuilder() {
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const initialPreset = TOURNAMENT_PRESETS.specialty;
  const [draft, setDraft] = useState<CustomTournamentDraft>({
    title: initialPreset.title,
    matchDate: new Date().toISOString().slice(0, 10),
    location: '대전 한밭체육관',
    tournamentType: 'open_tournament',
    tablesCount: 24,
    divisions: initialPreset.divisions,
    applicants: [],
  });

  // Step 2: 웹 접수 폼 상태
  const [activeDivId, setActiveDivId] = useState<string>(initialPreset.divisions[0].id);
  const [appName, setAppName] = useState('');
  const [appPartner, setAppPartner] = useState('');
  const [appClub, setAppClub] = useState('');
  const [appGrade, setAppGrade] = useState('4부');
  const [appRosterText, setAppRosterText] = useState('');

  // Step 3: 조편성 미리보기 선택 종목
  const [previewDivId, setPreviewDivId] = useState<string>(initialPreset.divisions[0].id);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [launching, setLaunching] = useState<boolean>(false);
  const [printMatchFormat, setPrintMatchFormat] = useState<PrintMatchFormat>('bo5');

  const moveDivision = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= draft.divisions.length || fromIdx === toIdx) return;
    setDraft((prev) => {
      const next = [...prev.divisions];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, divisions: next };
    });
  };

  const applyPreset = (key: 'specialty' | 'upper_lower' | 'standard') => {
    const p = TOURNAMENT_PRESETS[key];
    setDraft((prev) => ({
      ...prev,
      title: p.title,
      divisions: p.divisions.map((d) => ({ ...d })),
      applicants: [],
    }));
    setActiveDivId(p.divisions[0].id);
    setPreviewDivId(p.divisions[0].id);
  };

  const addDivision = () => {
    const id = `cdiv-${Date.now()}`;
    const next: CustomDivisionConfig = {
      id,
      eventType: 'singles',
      gender: '남',
      name: '새 부문 (자유 이름 입력)',
      gradeRange: '4~5부',
      teamSize: 4,
      teamFormat: '4S1D',
      groupSize: 3,
      entryFee: 20000,
      maxEntries: 48,
    };
    setDraft((prev) => ({ ...prev, divisions: [...prev.divisions, next] }));
  };

  const updateDivision = (id: string, patch: Partial<CustomDivisionConfig>) => {
    setDraft((prev) => ({
      ...prev,
      divisions: prev.divisions.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  };

  const removeDivision = (id: string) => {
    setDraft((prev) => {
      const nextDivs = prev.divisions.filter((d) => d.id !== id);
      return {
        ...prev,
        divisions: nextDivs,
        applicants: prev.applicants.filter((a) => a.divisionId !== id),
      };
    });
  };

  const activeDiv =
    draft.divisions.find((d) => d.id === activeDivId) || draft.divisions[0] || null;

  const applicantsInActiveDiv = useMemo(
    () => draft.applicants.filter((a) => a.divisionId === activeDiv?.id),
    [draft.applicants, activeDiv?.id]
  );

  const handleAddApplicant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDiv || !appName.trim()) return;

    let finalName = appName.trim();
    let roster: RegisteredApplicant['roster'];

    if (activeDiv.eventType === 'doubles') {
      const p2 = appPartner.trim() || '파트너';
      finalName = `${finalName}·${p2}`;
      roster = [
        { name: appName.trim(), grade: appGrade },
        { name: p2, grade: appGrade },
      ];
    } else if (activeDiv.eventType === 'team') {
      const tokens = appRosterText
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      roster = tokens.map((tok) => {
        const m = tok.match(/^(.+?)(\d|S|s|희망)$/);
        if (m) {
          const gr = m[2].toUpperCase() === 'S' ? '선수부' : /^\d$/.test(m[2]) ? `${m[2]}부` : m[2];
          return { name: m[1], grade: gr };
        }
        return { name: tok, grade: appGrade };
      });
    }

    const newApp: RegisteredApplicant = {
      id: `${activeDiv.id}-app-${Date.now()}`,
      divisionId: activeDiv.id,
      name: finalName,
      club: appClub.trim() || '무소속',
      grade: appGrade.trim() || activeDiv.gradeRange,
      roster,
    };

    setDraft((prev) => ({ ...prev, applicants: [...prev.applicants, newApp] }));
    setAppName('');
    setAppPartner('');
    setAppRosterText('');
  };

  const fillSampleApplicantsAll = () => {
    const generated: RegisteredApplicant[] = [];
    draft.divisions.forEach((d) => {
      const cnt = d.eventType === 'team' ? 9 : d.eventType === 'doubles' ? 12 : 18;
      generated.push(...generateSampleApplicantsForDivision(d, cnt));
    });
    setDraft((prev) => ({ ...prev, applicants: generated }));
  };

  const removeApplicant = (appId: string) => {
    setDraft((prev) => ({
      ...prev,
      applicants: prev.applicants.filter((a) => a.id !== appId),
    }));
  };

  const previewDiv =
    draft.divisions.find((d) => d.id === previewDivId) || draft.divisions[0] || null;
  const previewResult = useMemo(() => {
    if (!previewDiv) return { groups: [], sameClubConflicts: 0 };
    const apps = draft.applicants.filter((a) => a.divisionId === previewDiv.id);
    return autoAssignGroups(apps, previewDiv.groupSize);
  }, [draft.applicants, previewDiv]);

  const handleLaunchTournament = async () => {
    if (launching) return;
    const dataset = convertDraftToDataset(draft);
    if (dataset.divisions.length === 0) {
      alert('최소 1개 종목에 참가자를 접수(또는 ⚡ 테스트 참가자 자동 접수)해 주세요!');
      return;
    }
    setLaunching(true);
    try {
      localStorage.setItem(CUSTOM_DATASET_STORAGE_KEY, JSON.stringify(dataset));
    } catch {
      // ignore
    }

    const slug = generateBoardSlug('t');
    const saved = await saveBoardToDb({
      slug,
      dataset,
      matchDate: draft.matchDate,
      location: draft.location,
      tournamentType: draft.tournamentType,
    });
    setLaunching(false);

    if (saved.ok) {
      navigate(`/?t=${encodeURIComponent(slug)}`);
    } else {
      navigate('/?source=custom');
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-20">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white px-4 py-3 shadow">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-4 h-4" /> 대진표 보드로
            </Link>
            <div>
              <h1 className="text-base md:text-lg font-black">🛠️ 관리자 대회 개설 &amp; 웹 접수</h1>
              <div className="text-[11px] text-slate-300 font-semibold">
                자유 부문명(특산물·상/하위부) · 단식/복식/3~5인 단체전 · 3인 1조 자동 조편성
              </div>
            </div>
          </div>

          <button
            onClick={handleLaunchTournament}
            disabled={launching}
            className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs md:text-sm font-black inline-flex items-center gap-1.5 shadow transition disabled:opacity-60"
          >
            <Rocket className="w-4 h-4" />{' '}
            {launching ? 'DB 저장 중...' : `예선·본선 보드 실행 (${draft.applicants.length}명/팀)`}
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-5">
        {/* 3-Step Stepper */}
        <div className="grid grid-cols-3 gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
          {(
            [
              [1, '1. 대회·종목 자유 설계', Settings2],
              [2, `2. 웹 참가 접수 (${draft.applicants.length})`, Users],
              [3, '3. 3인 1조 자동 조편성', Shuffle],
            ] as const
          ).map(([s, label, Icon]) => (
            <button
              key={s}
              onClick={() => setStep(s)}
              className={`py-2.5 px-3 rounded-xl text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
                step === s
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" /> <span>{label}</span>
            </button>
          ))}
        </div>

        {/* ================================================================= */}
        {/* STEP 1: 대회 기본 정보 & 자유 종목 설계 */}
        {/* ================================================================= */}
        {step === 1 && (
          <div className="space-y-4">
            {/* 빠른 프리셋 */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
              <div className="text-xs font-black text-slate-600">
                ⚡ 빠른 대회 템플릿 선택 (선택 후 종목 이름·인원을 자유롭게 바꿀 수 있습니다)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {(Object.keys(TOURNAMENT_PRESETS) as Array<keyof typeof TOURNAMENT_PRESETS>).map(
                  (k) => {
                    const p = TOURNAMENT_PRESETS[k];
                    return (
                      <button
                        key={k}
                        onClick={() => applyPreset(k)}
                        className="text-left p-3.5 rounded-xl border-2 border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition"
                      >
                        <div className="text-sm font-black text-slate-900">{p.label}</div>
                        <div className="text-xs font-semibold text-slate-500 mt-0.5">{p.desc}</div>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {/* 대회 기본 정보 */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs font-extrabold text-slate-600 mb-1">대회명</label>
                <input
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-slate-600 mb-1">대회 날짜</label>
                <input
                  type="date"
                  value={draft.matchDate}
                  onChange={(e) => setDraft({ ...draft, matchDate: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-slate-600 mb-1">장소</label>
                <input
                  value={draft.location}
                  onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
            </div>

            {/* 종목·부문 자유 구성 */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm md:text-base font-black text-slate-900">
                  종목 및 자유 부문명 설정 ({draft.divisions.length}개 종목)
                </h2>
                <button
                  onClick={addDivision}
                  className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black inline-flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> 새 종목 추가
                </button>
              </div>

              <div className="space-y-2.5">
                {draft.divisions.map((div, idx) => (
                  <div
                    key={div.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverIdx !== idx) setDragOverIdx(idx);
                    }}
                    onDragLeave={() => {
                      if (dragOverIdx === idx) setDragOverIdx(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== idx) {
                        moveDivision(dragIdx, idx);
                      }
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    className={`p-3.5 rounded-xl border-2 transition grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end ${
                      dragOverIdx === idx && dragIdx !== idx
                        ? 'border-blue-500 bg-blue-50/70'
                        : dragIdx === idx
                        ? 'border-dashed border-slate-400 bg-slate-100 opacity-60'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="md:col-span-2">
                      <label className="flex items-center gap-1 text-[11px] font-bold text-slate-500 mb-1 cursor-grab active:cursor-grabbing">
                        <GripVertical className="w-3.5 h-3.5 text-slate-400" />
                        <span>#{idx + 1} 종목 유형</span>
                      </label>
                      <select
                        value={div.eventType}
                        onChange={(e) =>
                          updateDivision(div.id, { eventType: e.target.value as BuilderEventType })
                        }
                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-black"
                      >
                        <option value="singles">개인단식</option>
                        <option value="doubles">복식</option>
                        <option value="team">단체전</option>
                      </select>
                    </div>

                    <div className="md:col-span-1">
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">성별</label>
                      <select
                        value={div.gender}
                        onChange={(e) =>
                          updateDivision(div.id, { gender: e.target.value as BuilderGender })
                        }
                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-black"
                      >
                        <option value="남">남자</option>
                        <option value="여">여자</option>
                        <option value="혼성">혼성</option>
                      </select>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        부문 이름 (특산물·상/하위부 자유 입력)
                      </label>
                      <input
                        value={div.name}
                        onChange={(e) => updateDivision(div.id, { name: e.target.value })}
                        placeholder="예: 사과부 (1~3부), 남자 상위부"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-black"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        허용 부수 범위
                      </label>
                      <input
                        value={div.gradeRange}
                        onChange={(e) => updateDivision(div.id, { gradeRange: e.target.value })}
                        placeholder="예: 4~5부"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {div.eventType === 'team' ? '단체 인원' : '예선 조 구성'}
                      </label>
                      {div.eventType === 'team' ? (
                        <select
                          value={div.teamSize}
                          onChange={(e) =>
                            updateDivision(div.id, {
                              teamSize: Number(e.target.value) as 3 | 4 | 5,
                            })
                          }
                          className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-black"
                        >
                          <option value={3}>3인 단체전</option>
                          <option value={4}>4인 단체전</option>
                          <option value={5}>5인 단체전</option>
                        </select>
                      ) : (
                        <select
                          value={div.groupSize}
                          onChange={(e) =>
                            updateDivision(div.id, { groupSize: Number(e.target.value) as 3 | 4 })
                          }
                          className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-black"
                        >
                          <option value={3}>3명 1조 (상위 2명 본선)</option>
                          <option value={4}>4명 1조 (상위 2명 본선)</option>
                        </select>
                      )}
                    </div>

                    <div className="md:col-span-1">
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">정원</label>
                      <input
                        type="number"
                        value={div.maxEntries}
                        onChange={(e) =>
                          updateDivision(div.id, { maxEntries: Math.max(4, Number(e.target.value)) })
                        }
                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-center"
                      />
                    </div>

                    <div className="md:col-span-1 flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => moveDivision(idx, idx - 1)}
                        disabled={idx === 0}
                        className="h-9 w-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 flex items-center justify-center"
                        title="위로 이동"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveDivision(idx, idx + 1)}
                        disabled={idx === draft.divisions.length - 1}
                        className="h-9 w-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 flex items-center justify-center"
                        title="아래로 이동"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeDivision(div.id)}
                        disabled={draft.divisions.length <= 1}
                        className="h-9 w-8 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-30 flex items-center justify-center"
                        title="종목 삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  onClick={() => {
                    if (draft.divisions[0]) setActiveDivId(draft.divisions[0].id);
                    setStep(2);
                  }}
                  className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black"
                >
                  다음: 웹 참가 접수 테스트 →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* STEP 2: 웹 참가 접수 (단식·복식·3/4/5인 단체전 + 테스트 자동 채우기) */}
        {/* ================================================================= */}
        {step === 2 && activeDiv && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {draft.divisions.map((d) => {
                    const cnt = draft.applicants.filter((a) => a.divisionId === d.id).length;
                    return (
                      <button
                        key={d.id}
                        onClick={() => setActiveDivId(d.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-black border transition ${
                          d.id === activeDiv.id
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-blue-400'
                        }`}
                      >
                        {d.name} ({cnt})
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={fillSampleApplicantsAll}
                  className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black inline-flex items-center gap-1.5"
                >
                  <Zap className="w-4 h-4" /> 전 종목 테스트 참가자 자동 접수
                </button>
              </div>

              {/* 참가자 1건 직접 접수 폼 */}
              <form
                onSubmit={handleAddApplicant}
                className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-200 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
              >
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                    {activeDiv.eventType === 'team'
                      ? '팀명'
                      : activeDiv.eventType === 'doubles'
                      ? '선수 1 이름'
                      : '선수 이름'}
                  </label>
                  <input
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder={
                      activeDiv.eventType === 'team' ? '예: 대덕밸리클럽A' : '예: 박만영'
                    }
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  />
                </div>

                {activeDiv.eventType === 'doubles' && (
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      파트너 이름
                    </label>
                    <input
                      value={appPartner}
                      onChange={(e) => setAppPartner(e.target.value)}
                      placeholder="예: 박병재"
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                    />
                  </div>
                )}

                <div className="md:col-span-3">
                  <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                    소속 동호회
                  </label>
                  <input
                    value={appClub}
                    onChange={(e) => setAppClub(e.target.value)}
                    placeholder="예: 대덕밸리클럽"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                    신청 부수
                  </label>
                  <input
                    value={appGrade}
                    onChange={(e) => setAppGrade(e.target.value)}
                    placeholder="예: 4부"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  />
                </div>

                {activeDiv.eventType === 'team' && (
                  <div className="md:col-span-10">
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      출전 선수 {activeDiv.teamSize}명 명단 (띄어쓰기로 구분, 예: 박만영4 박병재4 김형찬5 서상국5)
                    </label>
                    <input
                      value={appRosterText}
                      onChange={(e) => setAppRosterText(e.target.value)}
                      placeholder="박만영4 박병재4 김형찬5 서상국5"
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                    />
                  </div>
                )}

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-black inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> 접수 추가
                  </button>
                </div>
              </form>

              {/* 접수된 목록 */}
              <div className="text-xs font-extrabold text-slate-600">
                접수 명단 ({applicantsInActiveDiv.length} / {activeDiv.maxEntries})
              </div>
              {applicantsInActiveDiv.length === 0 ? (
                <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 text-xs font-bold text-slate-400">
                  아직 접수된 참가자가 없습니다. 위 폼으로 직접 입력하거나 우측 상단{' '}
                  <b className="text-amber-600">[⚡ 전 종목 테스트 참가자 자동 접수]</b>를 눌러보세요!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {applicantsInActiveDiv.map((a, idx) => (
                    <div
                      key={a.id}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 truncate">
                          {idx + 1}. {a.name}{' '}
                          <span className="text-blue-600">{a.grade}</span>
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500 truncate">
                          {a.club}
                          {a.roster?.length
                            ? ` · ${a.roster.map((m) => `${m.name}(${m.grade})`).join(', ')}`
                            : ''}
                        </div>
                      </div>
                      <button
                        onClick={() => removeApplicant(a.id)}
                        className="text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 flex justify-between">
                <button
                  onClick={() => setStep(1)}
                  className="h-10 px-4 rounded-xl border border-slate-300 bg-white text-xs font-black text-slate-700"
                >
                  ← 1단계: 종목 수정
                </button>
                <button
                  onClick={() => {
                    if (draft.divisions[0]) setPreviewDivId(draft.divisions[0].id);
                    setStep(3);
                  }}
                  className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-black"
                >
                  다음: 3인 1조 자동 조편성 확인 →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* STEP 3: 자동 조편성 미리보기 (같은 동호회 회피) -> 실시간 보드 실행! */}
        {/* ================================================================= */}
        {step === 3 && previewDiv && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {draft.divisions.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setPreviewDivId(d.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-black border transition ${
                        d.id === previewDiv.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {d.name}
                    </button>
                  ))}
                </div>

                <span
                  className={`text-xs font-black px-3 py-1 rounded-full inline-flex items-center gap-1 ${
                    previewResult.sameClubConflicts === 0
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  같은 동호회 조 충돌: {previewResult.sameClubConflicts}건
                </span>
              </div>

              {previewResult.groups.length === 0 ? (
                <div className="p-8 text-center text-xs font-bold text-slate-400">
                  이 종목에 접수된 참가자가 없습니다. 2단계에서 참가자를 접수해 주세요.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 overflow-hidden bg-white">
                  {previewResult.groups.map((g) => (
                    <div
                      key={g.groupNo}
                      className="px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2 hover:bg-slate-50/80 transition"
                    >
                      <span className="bg-slate-900 text-white text-xs font-black px-2.5 py-1 rounded-md shrink-0 w-fit min-w-[46px] text-center">
                        {g.groupNo}조
                      </span>
                      <div className="flex-1 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        {g.entries.map((e, i) => (
                          <div
                            key={e.id}
                            className="inline-flex items-baseline gap-1 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1"
                          >
                            <span className="text-[11px] font-bold text-slate-400">{i + 1}.</span>
                            <span className="font-black text-slate-900">{e.name}</span>
                            {e.grade && (
                              <span className="text-[11px] font-extrabold text-blue-600">
                                {e.grade}
                              </span>
                            )}
                            <span className="text-[11px] font-semibold text-slate-500">
                              ({e.club})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 조편성 완료 즉시 오프라인 하드카피 인쇄 바 */}
              {previewResult.groups.length > 0 && (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
                    <Printer className="w-4 h-4 text-indigo-600" />
                    조편성된 명단으로 종이 기록지·벽보를 바로 출력할 수 있습니다:
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex bg-white border border-indigo-300 rounded-lg p-0.5 gap-0.5 mr-1">
                      {(
                        [
                          ['bo5', '5판 3선승'],
                          ['bo3', '3판 2선승'],
                        ] as const
                      ).map(([fmt, label]) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setPrintMatchFormat(fmt)}
                          className={`px-2 py-1 rounded-md text-[11px] font-black transition ${
                            printMatchFormat === fmt
                              ? 'bg-indigo-600 text-white'
                              : 'text-indigo-700 hover:bg-indigo-50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        const ds = convertDraftToDataset(draft);
                        const target = ds.divisions.find((d) => d.id === previewDiv.id);
                        if (target) printGroupScoresheets(ds.tournamentTitle, target, {}, false, 2, printMatchFormat);
                      }}
                      className="h-8 px-3 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-600 hover:text-white text-indigo-800 text-xs font-black transition"
                    >
                      📄 예선 기록지 (2조/장)
                    </button>
                    <button
                      onClick={() => {
                        const ds = convertDraftToDataset(draft);
                        const target = ds.divisions.find((d) => d.id === previewDiv.id);
                        if (target) printGroupScoresheets(ds.tournamentTitle, target, {}, false, 4, printMatchFormat);
                      }}
                      className="h-8 px-3 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-600 hover:text-white text-indigo-800 text-xs font-black transition"
                    >
                      📄 예선 기록지 (4조/장)
                    </button>
                    <button
                      onClick={() => {
                        const ds = convertDraftToDataset(draft);
                        const target = ds.divisions.find((d) => d.id === previewDiv.id);
                        if (target) printMainBracketWallSheet(ds.tournamentTitle, target, {}, {}, false);
                      }}
                      className="h-8 px-3 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-600 hover:text-white text-indigo-800 text-xs font-black transition"
                    >
                      🏆 이 종목 빈 본선 벽보
                    </button>
                    <button
                      onClick={() => printClubCheckinList(convertDraftToDataset(draft))}
                      className="h-8 px-3 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-600 hover:text-white text-indigo-800 text-xs font-black transition"
                    >
                      📋 전체 동호회 체크인부
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={() => setStep(2)}
                  className="h-11 px-4 rounded-xl border border-slate-300 bg-white text-xs font-black text-slate-700"
                >
                  ← 2단계: 참가 접수 수정
                </button>
                <button
                  onClick={handleLaunchTournament}
                  disabled={launching}
                  className="h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black inline-flex items-center gap-2 shadow-lg transition disabled:opacity-60"
                >
                  <Rocket className="w-4 h-4" />{' '}
                  {launching ? 'Supabase DB 저장 및 실행 중...' : '이 대회 저장 및 실시간 보드 실행!'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
