// v2/app/src/components/tournament/PrintCenterModal.tsx
// 오프라인 하드카피 4종 인쇄 센터 + 비상용 JSON 백업/복원 모달

import { useRef, useState } from 'react';
import {
  Printer,
  FileSpreadsheet,
  Trophy,
  ClipboardCheck,
  QrCode,
  HardDriveDownload,
  HardDriveUpload,
  X,
} from 'lucide-react';
import {
  printClubCheckinList,
  printGroupScoresheets,
  printMainBracketWallSheet,
  printVenueQrPoster,
  type PrintMatchFormat,
} from '../../core/printHardcopy';
import type {
  DaejeonTournamentDataset,
  GroupMatchScore,
  RawDivision,
} from '../../core/tournamentEngine';

interface PrintCenterModalProps {
  open: boolean;
  onClose: () => void;
  dataset: DaejeonTournamentDataset;
  currentDiv: RawDivision;
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  onRestoreBackup: (
    groupScores: Record<string, Record<string, GroupMatchScore>>,
    bracketScores: Record<string, Record<string, GroupMatchScore>>
  ) => void;
}

export function PrintCenterModal({
  open,
  onClose,
  dataset,
  currentDiv,
  groupScoresByDiv,
  bracketScoresByDiv,
  onRestoreBackup,
}: PrintCenterModalProps) {
  const [includeScores, setIncludeScores] = useState<boolean>(false);
  const [groupsPerPage, setGroupsPerPage] = useState<2 | 4>(2);
  const [matchFormat, setMatchFormat] = useState<PrintMatchFormat>('bo5');
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const curGroupScores = groupScoresByDiv[currentDiv.id] || {};
  const curBracketScores = bracketScoresByDiv[currentDiv.id] || {};
  const liveUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://manyoungpark.github.io/pingpong_league/v2/';

  let bSize = 2;
  while (bSize < currentDiv.groups.length * 2) bSize *= 2;
  const wallPages = bSize <= 32 ? 1 : bSize / 32;

  const handleDownloadJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      tournamentTitle: dataset.tournamentTitle,
      groupScoresByDiv,
      bracketScoresByDiv,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = dataset.tournamentTitle.replace(/[\\/:*?"<>|]/g, '_');
    a.download = `${safeName}_오프라인백업_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('✅ 현재 전체 점수를 오프라인 백업(.json) 파일로 저장했습니다.');
  };

  const handleRestoreJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        groupScoresByDiv?: Record<string, Record<string, GroupMatchScore>>;
        bracketScoresByDiv?: Record<string, Record<string, GroupMatchScore>>;
      };
      if (!parsed.groupScoresByDiv && !parsed.bracketScoresByDiv) {
        throw new Error('올바른 대회 백업 JSON 파일이 아닙니다.');
      }
      onRestoreBackup(parsed.groupScoresByDiv || {}, parsed.bracketScoresByDiv || {});
      setBackupMsg(`✅ "${file.name}" 백업 파일에서 점수를 복원했습니다.`);
    } catch (err) {
      setBackupMsg(
        `⚠️ 복원 실패: ${err instanceof Error ? err.message : '파일 형식을 확인해 주세요.'}`
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <Printer className="w-5 h-5 text-emerald-400" />
              <h2 className="text-base md:text-lg font-black">
                오프라인 하드카피 인쇄 센터 &amp; 비상 백업
              </h2>
            </div>
            <div className="text-xs text-slate-300 font-semibold mt-0.5">
              현재 선택 종목: <b className="text-amber-300">{currentDiv.title}</b> ({currentDiv.groups.length}조 · 본선 {bSize}강)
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
          {/* 출력 모드 + A4 장당 조 수 + 5판3선승/3판2선승 선택 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 cursor-pointer">
              <div>
                <div className="text-xs font-black text-slate-900">현재 점수 포함</div>
                <div className="text-[11px] font-semibold text-slate-500">끄면 빈 기록지</div>
              </div>
              <input
                type="checkbox"
                checked={includeScores}
                onChange={(e) => setIncludeScores(e.target.checked)}
                className="w-4 h-4 accent-blue-600 shrink-0"
              />
            </label>

            <div className="flex items-center justify-between gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
              <div>
                <div className="text-xs font-black text-slate-900">장당 조 수</div>
                <div className="text-[11px] font-semibold text-slate-500">A4 배치</div>
              </div>
              <div className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 gap-0.5 shrink-0">
                {([2, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setGroupsPerPage(n)}
                    className={`px-2 py-1 rounded-md text-xs font-black transition ${
                      groupsPerPage === n
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {n}조
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
              <div>
                <div className="text-xs font-black text-slate-900">경기 방식</div>
                <div className="text-[11px] font-semibold text-slate-500">세트별 점수칸</div>
              </div>
              <div className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 gap-0.5 shrink-0">
                {(
                  [
                    ['bo5', '5판3선'],
                    ['bo3', '3판2선'],
                  ] as const
                ).map(([fmt, label]) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setMatchFormat(fmt)}
                    className={`px-2 py-1 rounded-md text-xs font-black transition ${
                      matchFormat === fmt
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 4종 하드카피 출력 버튼 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() =>
                printGroupScoresheets(
                  dataset.tournamentTitle,
                  currentDiv,
                  curGroupScores,
                  includeScores,
                  groupsPerPage,
                  matchFormat
                )
              }
              className="text-left p-4 rounded-2xl border-2 border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition space-y-1.5"
            >
              <div className="flex items-center gap-2 text-blue-700 font-black text-sm">
                <FileSpreadsheet className="w-4 h-4" /> 1. 예선 조별 기록지 ({groupsPerPage}조/장 · {matchFormat === 'bo3' ? '3세트' : '5세트'})
              </div>
              <p className="text-xs font-semibold text-slate-500">
                A4 {groupsPerPage === 4 ? '가로 2×2' : '세로 2단'} ({Math.ceil(currentDiv.groups.length / groupsPerPage)}장). 동률 점수득실 계산용 세트별 점수칸 + 서명란 포함.
              </p>
            </button>

            <button
              onClick={() =>
                printMainBracketWallSheet(
                  dataset.tournamentTitle,
                  currentDiv,
                  curGroupScores,
                  curBracketScores,
                  includeScores
                )
              }
              className="text-left p-4 rounded-2xl border-2 border-slate-200 hover:border-amber-500 hover:bg-amber-50/40 transition space-y-1.5"
            >
              <div className="flex items-center gap-2 text-amber-700 font-black text-sm">
                <Trophy className="w-4 h-4" /> 2. 본선 벽보 대진표 ({bSize}강)
              </div>
              <p className="text-xs font-semibold text-slate-500">
                A4/A3 가로 출력 ({wallPages}장 자동 분할). ITTF 시드·BYE 미리 인쇄 → 벽면 부착용.
              </p>
            </button>

            <button
              onClick={() => printClubCheckinList(dataset)}
              className="text-left p-4 rounded-2xl border-2 border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40 transition space-y-1.5"
            >
              <div className="flex items-center gap-2 text-emerald-700 font-black text-sm">
                <ClipboardCheck className="w-4 h-4" /> 3. 동호회별 체크인부 (A4)
              </div>
              <p className="text-xs font-semibold text-slate-500">
                전체 종목 참가자를 동호회 가나다순으로 정렬. 참가비·기념품·서명 체크박스 포함.
              </p>
            </button>

            <button
              onClick={() => printVenueQrPoster(dataset.tournamentTitle, liveUrl)}
              className="text-left p-4 rounded-2xl border-2 border-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 transition space-y-1.5"
            >
              <div className="flex items-center gap-2 text-indigo-700 font-black text-sm">
                <QrCode className="w-4 h-4" /> 4. 체육관 부착용 QR 포스터
              </div>
              <p className="text-xs font-semibold text-slate-500">
                체육관 입구·벽면 부착용 A4 대형 QR 안내문. 기본 카메라 스캔으로 즉시 접속 유도.
              </p>
            </button>
          </div>

          {/* 오프라인 비상 백업/복원 */}
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <div className="text-xs font-black text-slate-700">
              💾 본부석 노트북 오프라인 비상 백업 / 복원 (인터넷 두절 대비)
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleDownloadJsonBackup}
                className="h-10 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1.5 transition"
              >
                <HardDriveDownload className="w-4 h-4" /> 현재 점수 백업 저장 (.json)
              </button>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json"
                onChange={handleRestoreJsonBackup}
                className="hidden"
              />
              <button
                onClick={() => restoreInputRef.current?.click()}
                className="h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-black inline-flex items-center gap-1.5 transition"
              >
                <HardDriveUpload className="w-4 h-4" /> 백업 파일 복원 (.json)
              </button>
            </div>
            {backupMsg && (
              <div className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                {backupMsg}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
