// v2/app/src/components/tournament/AiScoresheetModal.tsx
// Paper-to-Live: 종이 기록지 사진 촬영/업로드 -> AI 파싱 -> 본부석 1초 검수 -> 실시간 대진표 즉시 반영 모달

import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  X,
  Loader2,
} from 'lucide-react';
import {
  getSavedGeminiKey,
  parseScoresheetPhoto,
  saveGeminiKey,
  type AiScoresheetResult,
  type ParsedMatchItem,
} from '../../core/aiScoresheetParser';
import {
  computeGroupStandings,
  type GroupMatchScore,
  type RawDivision,
} from '../../core/tournamentEngine';

interface AiScoresheetModalProps {
  open: boolean;
  onClose: () => void;
  division: RawDivision;
  onApplyGroupScores: (groupNo: number, scores: Record<string, GroupMatchScore>) => void;
}

export function AiScoresheetModal({
  open,
  onClose,
  division,
  onApplyGroupScores,
}: AiScoresheetModalProps) {
  const [targetGroupNo, setTargetGroupNo] = useState<number>(division.groups[0]?.groupNo || 1);
  const [apiKey, setApiKey] = useState<string>(() => getSavedGeminiKey());
  const [showKeyBox, setShowKeyBox] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AiScoresheetResult | null>(null);
  const [editedMatches, setEditedMatches] = useState<ParsedMatchItem[]>([]);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  const selectedGroup = useMemo(
    () =>
      division.groups.find((g) => g.groupNo === (result?.detectedGroupNo || targetGroupNo)) ||
      division.groups[0],
    [division.groups, result?.detectedGroupNo, targetGroupNo]
  );

  // 검수 중인 점수로 예선 1·2위 본선 진출 실시간 미리보기
  const standingsPreview = useMemo(() => {
    if (!selectedGroup || editedMatches.length === 0) return null;
    const scoreMap: Record<string, GroupMatchScore> = {};
    editedMatches.forEach((m) => {
      scoreMap[m.matchKey] = { s1: m.s1, s2: m.s2 };
    });
    return computeGroupStandings(selectedGroup, scoreMap);
  }, [selectedGroup, editedMatches]);

  if (!open) return null;

  const runParse = async (file: File | null) => {
    setErrorMsg(null);
    setLoading(true);
    setResult(null);
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    } else {
      setPreviewUrl(null);
    }

    try {
      const parsed = await parseScoresheetPhoto(file, division, targetGroupNo, apiKey);
      setResult(parsed);
      setEditedMatches(parsed.matches);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI 판독 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void runParse(file);
  };

  const updateMatchScore = (idx: number, field: 's1' | 's2', val: number) => {
    setEditedMatches((prev) =>
      prev.map((m, i) => {
        if (i !== idx) return m;
        const next = { ...m, [field]: val };
        const maxS = Math.max(next.s1, next.s2);
        const minS = Math.min(next.s1, next.s2);
        next.valid = next.s1 !== next.s2 && ((maxS === 3 && minS <= 2) || (maxS === 2 && minS <= 1));
        return next;
      })
    );
  };

  const handleConfirmApply = () => {
    if (!result) return;
    const scoreMap: Record<string, GroupMatchScore> = {};
    editedMatches.forEach((m) => {
      scoreMap[m.matchKey] = { s1: m.s1, s2: m.s2 };
    });
    onApplyGroupScores(result.detectedGroupNo, scoreMap);
    setResult(null);
    setEditedMatches([]);
    setPreviewUrl(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-400" />
              <h2 className="text-base md:text-lg font-black">
                📸 AI 종이 기록지 스캐너 (Paper-to-Live)
              </h2>
            </div>
            <div className="text-xs text-slate-300 font-semibold mt-0.5">
              {division.title} · 종이 기록지 사진 촬영 → AI 자동 판독 → 검수 후 실시간 반영
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-9 w-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* 대상 조 선택 + Gemini API Key 상태 */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-slate-600">대상 조:</span>
              <select
                value={targetGroupNo}
                onChange={(e) => setTargetGroupNo(Number(e.target.value))}
                className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-black text-slate-900"
              >
                {division.groups.map((g) => (
                  <option key={g.groupNo} value={g.groupNo}>
                    {g.groupNo}조 ({g.entries.map((e) => e.name).join(', ')})
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={() => setShowKeyBox((v) => !v)}
              className={`h-9 px-3 rounded-lg text-xs font-black inline-flex items-center gap-1.5 border transition ${
                apiKey.trim()
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              {apiKey.trim() ? '🟢 실 Gemini AI 연결됨' : '🟡 데모 모드 (API 키 설정)'}
            </button>
          </div>

          {/* 접이식 Gemini API Key 입력 박스 */}
          {showKeyBox && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
              <div className="text-xs font-black text-amber-900">
                🔑 Google Gemini API 키 (브라우저 로컬에만 저장 · 실제 손글씨 기록지 인식용)
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIzaSy... (미입력 시 데모 모드로 동작)"
                  className="flex-1 h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs font-bold"
                />
                <button
                  onClick={() => {
                    saveGeminiKey(apiKey);
                    setShowKeyBox(false);
                  }}
                  className="h-9 px-3.5 rounded-lg bg-slate-900 text-white text-xs font-black"
                >
                  저장
                </button>
              </div>
            </div>
          )}

          {/* 촬영 / 사진 업로드 / 샘플 체험 버튼 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              onClick={() => cameraRef.current?.click()}
              disabled={loading}
              className="h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 shadow transition"
            >
              <Camera className="w-4 h-4" /> 카메라로 기록지 촬영
            </button>
            <button
              onClick={() => galleryRef.current?.click()}
              disabled={loading}
              className="h-12 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition"
            >
              <ImagePlus className="w-4 h-4" /> 기록지 사진 선택
            </button>
            <button
              onClick={() => void runParse(null)}
              disabled={loading}
              className="h-12 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition"
            >
              <Sparkles className="w-4 h-4" /> 샘플 기록지 즉시 체험
            </button>
          </div>

          {loading && (
            <div className="p-8 text-center rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <Loader2 className="w-7 h-7 text-blue-600 animate-spin mx-auto" />
              <div className="text-sm font-black text-slate-800">
                AI가 기록지 손글씨 점수·서명을 판독하고 있습니다…
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 판독 결과 검수 영역 */}
          {result && !loading && (
            <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/30 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="bg-slate-900 text-white text-xs font-black px-2.5 py-1 rounded-lg">
                    {result.detectedGroupNo}조 판독 완료
                  </span>
                  <span
                    className={`text-xs font-black px-2.5 py-1 rounded-full inline-flex items-center gap-1 ${
                      editedMatches.every((m) => m.valid)
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {editedMatches.every((m) => m.valid) ? '교차 검증 통과' : '점수 수동 확인 필요'}
                  </span>
                  {result.signaturesDetected && (
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      ✍️ 서명 감지됨
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-bold text-slate-500">
                  {result.mode === 'gemini_live' ? 'Gemini 2.5 Flash 실판독' : '데모 시뮬레이션'}
                </span>
              </div>

              <div className="text-xs font-semibold text-slate-600 bg-white rounded-lg px-3 py-2 border border-slate-200">
                💡 {result.notes}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {previewUrl && (
                  <div className="md:col-span-5">
                    <img
                      src={previewUrl}
                      alt="촬영된 기록지"
                      className="w-full max-h-60 object-contain rounded-xl border border-slate-200 bg-slate-100"
                    />
                  </div>
                )}

                <div className={previewUrl ? 'md:col-span-7 space-y-2' : 'md:col-span-12 space-y-2'}>
                  <div className="text-xs font-black text-slate-700">
                    경기별 판독 결과 (잘못 읽힌 숫자가 있으면 바로 수정 가능)
                  </div>
                  {editedMatches.map((m, idx) => (
                    <div
                      key={m.matchKey}
                      className={`p-2.5 rounded-xl border bg-white grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2 text-xs ${
                        m.valid ? 'border-slate-200' : 'border-amber-400 bg-amber-50/40'
                      }`}
                    >
                      <span className="font-black text-slate-900 truncate text-right">
                        {m.p1Name}
                      </span>
                      <div className="flex items-center gap-1">
                        <select
                          value={m.s1}
                          onChange={(e) => updateMatchScore(idx, 's1', Number(e.target.value))}
                          className="h-8 w-12 rounded-lg border border-slate-300 text-center font-black text-sm"
                        >
                          {[0, 1, 2, 3].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                        <span className="font-black text-slate-400">:</span>
                        <select
                          value={m.s2}
                          onChange={(e) => updateMatchScore(idx, 's2', Number(e.target.value))}
                          className="h-8 w-12 rounded-lg border border-slate-300 text-center font-black text-sm"
                        >
                          {[0, 1, 2, 3].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                      <span className="font-black text-slate-900 truncate text-left">
                        {m.p2Name}
                      </span>
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                        {Math.round(m.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 자동 계산된 1·2위 본선 진출 미리보기 */}
              {standingsPreview && (
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] font-black text-slate-500 mb-1.5">
                    🏆 반영 시 자동 확정되는 {result.detectedGroupNo}조 순위
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {standingsPreview.standings.map((st) => (
                      <span
                        key={st.entry.id}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                          st.rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : st.rank === 2
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {st.rank}위 {st.entry.name} ({st.wins}승 {st.losses}패)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => {
                    setResult(null);
                    setEditedMatches([]);
                  }}
                  className="h-11 px-4 rounded-xl border border-slate-300 bg-white text-xs font-black text-slate-700"
                >
                  다시 촬영
                </button>
                <button
                  onClick={handleConfirmApply}
                  className="h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black inline-flex items-center gap-1.5 shadow-lg transition"
                >
                  <CheckCircle2 className="w-4 h-4" /> 검수 완료 · 실시간 대진표에 즉시 반영!
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
