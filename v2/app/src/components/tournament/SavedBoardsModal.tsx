// v2/app/src/components/tournament/SavedBoardsModal.tsx
// Supabase DB(pingpong_v2.live_boards)에 영구 저장된 대회 목록 조회 · 전환 · 링크 복사 모달

import { useEffect, useState } from 'react';
import {
  X,
  Database,
  RefreshCw,
  Copy,
  Check,
  Trash2,
  FolderOpen,
  CloudOff,
  Save,
  ExternalLink,
} from 'lucide-react';
import {
  deleteSavedBoardFromDb,
  listSavedBoards,
  type SavedBoardSummary,
} from '../../core/boardRepository';

interface SavedBoardsModalProps {
  open: boolean;
  onClose: () => void;
  currentSlug: string;
  currentTitle: string;
  isHost: boolean;
  onSelectDefault: () => void;
  onSelectBoard: (slug: string) => void;
  onSaveCurrentToDb: () => Promise<void>;
}

export function SavedBoardsModal({
  open,
  onClose,
  currentSlug,
  currentTitle,
  isHost,
  onSelectDefault,
  onSelectBoard,
  onSaveCurrentToDb,
}: SavedBoardsModalProps) {
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [boards, setBoards] = useState<SavedBoardSummary[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [savingCurrent, setSavingCurrent] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fetchBoards = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await listSavedBoards(40);
    setConnected(res.connected);
    setBoards(res.boards);
    if (!res.connected && res.error) {
      setErrorMsg(res.error);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (open) {
      fetchBoards();
    }
  }, [open]);

  if (!open) return null;

  const copyShareLink = async (slug: string) => {
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = slug === 'daejeon_8th_live' ? base : `${base}#/?t=${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug(null), 1800);
    } catch {
      window.prompt('아래 대회 공유 주소를 복사해 주세요:', url);
    }
  };

  const handleDelete = async (slug: string, title: string) => {
    if (!isHost) return;
    if (
      !window.confirm(
        `"${title}" 대회를 DB에서 완전히 삭제할까요?\n\n※ 이 대회의 경기 점수·입상·개인전적·상대전적만 삭제되며, 다른 대회 기록은 전혀 영향받지 않습니다.`
      )
    ) {
      return;
    }
    const ok = await deleteSavedBoardFromDb(slug);
    if (ok) {
      setBoards((prev) => prev.filter((b) => b.slug !== slug));
      try {
        localStorage.removeItem(`pingpong_v2_scores_${slug}`);
      } catch {
        // ignore
      }
      setStatusNotice(`🗑️ "${title}" 대회가 DB에서 깔끔하게 삭제되었습니다.`);
      if (slug === currentSlug) {
        onSelectDefault();
      }
    } else {
      setStatusNotice(`⚠️ "${title}" 삭제 중 오류가 발생했습니다.`);
    }
  };

  const handleSaveCurrent = async () => {
    setSavingCurrent(true);
    await onSaveCurrentToDb();
    await fetchBoards();
    setSavingCurrent(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">저장된 대회 목록 (Supabase DB)</h2>
              <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                {connected === true && (
                  <span className="text-emerald-700">● pingpong_v2 DB 연결됨 ({boards.length}개 대회)</span>
                )}
                {connected === false && (
                  <span className="text-amber-700">● DB 미연결 (로컬 저장 모드)</span>
                )}
                {connected === null && <span>연결 상태 확인 중...</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={fetchBoards}
              disabled={loading}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> 새로고침
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-500 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {statusNotice && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-800">
              {statusNotice}
            </div>
          )}
          {/* DB 미연결 안내 배너 */}
          {connected === false && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
              <div className="font-black flex items-center gap-1.5 text-amber-900">
                <CloudOff className="w-4 h-4 text-amber-600" />
                Supabase `pingpong_v2` 스키마가 아직 활성화되지 않았습니다.
              </div>
              <p className="font-semibold text-amber-900/90 leading-relaxed">
                Supabase 대시보드에서 <b>① SQL Editor → <code>v2/supabase/schema_v2.sql</code> 실행</b> 및{' '}
                <b>② Project Settings → Data API → Exposed schemas에 <code>pingpong_v2</code> 추가</b>만 1회 완료하면
                모든 대회와 스코어가 DB에 자동 영구 저장됩니다.
              </p>
              {errorMsg && (
                <div className="text-[11px] font-mono bg-white/80 border border-amber-200 rounded px-2 py-1 text-amber-800 break-all">
                  {errorMsg}
                </div>
              )}
            </div>
          )}

          {/* 현재 보고 있는 대회를 DB에 저장/동기화 버튼 */}
          {connected && (
            <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <div className="font-black text-indigo-950">현재 열린 대회: {currentTitle}</div>
                <div className="text-[11px] font-semibold text-indigo-700">
                  슬러그 ID: <code className="font-mono bg-white px-1.5 py-0.5 rounded">{currentSlug}</code>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => copyShareLink(currentSlug)}
                  className="h-8 px-3 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-100 text-indigo-800 text-xs font-black inline-flex items-center gap-1"
                >
                  {copiedSlug === currentSlug ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" /> 링크 복사됨!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> 공유 링크 복사
                    </>
                  )}
                </button>
                <button
                  onClick={handleSaveCurrent}
                  disabled={savingCurrent}
                  className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" /> {savingCurrent ? '저장 중...' : 'DB에 저장/갱신'}
                </button>
              </div>
            </div>
          )}

          {/* 기본 탑재 대회 카드 */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wide px-1">
              기본 샘플 대회
            </div>
            <div
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 transition ${
                currentSlug === 'daejeon_8th_live'
                  ? 'border-blue-400 bg-blue-50/60'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div>
                <div className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  🏓 제8회 대전광역시협회장배 탁구대회
                  {currentSlug === 'daejeon_8th_live' && (
                    <span className="text-[10px] font-black bg-blue-600 text-white px-1.5 py-0.5 rounded">
                      현재 열림
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  22개 종목 · 단식 1,117명 + 단체전 193팀 (기본 탑재)
                </div>
              </div>
              <button
                onClick={() => {
                  onSelectDefault();
                  onClose();
                }}
                className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1"
              >
                <FolderOpen className="w-3.5 h-3.5" /> 열기
              </button>
            </div>
          </div>

          {/* DB 저장 대회 목록 */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-black text-slate-400 uppercase tracking-wide px-1">
              DB 영구 저장 대회 ({boards.length})
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs font-bold text-slate-400">
                저장된 대회 목록을 불러오는 중...
              </div>
            ) : boards.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-slate-400 rounded-xl border border-dashed border-slate-200">
                {connected
                  ? '아직 DB에 저장된 대회가 없습니다. 상단 [대회 개설]에서 새 대회를 만들거나 [DB에 저장/갱신]을 눌러보세요!'
                  : 'DB 연결 후 저장된 대회 목록이 여기에 표시됩니다.'}
              </div>
            ) : (
              <div className="space-y-2">
                {boards.map((b) => {
                  const isCurrent = b.slug === currentSlug;
                  return (
                    <div
                      key={b.slug}
                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 transition ${
                        isCurrent
                          ? 'border-emerald-400 bg-emerald-50/50'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{b.title}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded">
                              현재 열림
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500 mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
                          <span>📅 {b.match_date}</span>
                          {b.location && <span>📍 {b.location}</span>}
                          <span>
                            {b.divisions_count}개 종목 · {b.entries_count.toLocaleString()}명/팀
                          </span>
                          <span className="font-mono text-slate-400">?t={b.slug}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => copyShareLink(b.slug)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1"
                          title="이 대회의 공유 URL 복사"
                        >
                          {copiedSlug === b.slug ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          링크
                        </button>
                        <button
                          onClick={() => {
                            onSelectBoard(b.slug);
                            onClose();
                          }}
                          className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-black inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> 열기
                        </button>
                        {isHost && (
                          <button
                            onClick={() => handleDelete(b.slug, b.title)}
                            className="h-8 px-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-black inline-flex items-center gap-1"
                            title="이 대회와 관련 경기·통계만 DB에서 완전 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> 삭제
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
