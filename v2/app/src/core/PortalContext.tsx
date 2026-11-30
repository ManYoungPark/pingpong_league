import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  DEMO_ADMIN_ENTRIES,
  DEMO_COURTS,
  DEMO_MATCHES,
  DEMO_PLAYERS,
  DEMO_SCORESHEETS,
  DEMO_TOURNAMENTS,
} from './demoData';
import { checkV2Connection } from './supabase';
import type {
  AdminEntryRecord,
  CourtRecord,
  MatchRecord,
  PendingScoresheet,
  PlayerRecord,
  TournamentRecord,
} from './types';

interface PortalContextValue {
  dbConnected: boolean;
  tournaments: TournamentRecord[];
  players: PlayerRecord[];
  matches: MatchRecord[];
  courts: CourtRecord[];
  adminEntries: AdminEntryRecord[];
  scoresheets: PendingScoresheet[];
  pinnedPlayerId: string;
  setPinnedPlayerId: (id: string) => void;
  approveScoresheet: (sheetId: string) => void;
  callCourt: (tableNo: number) => void;
  markEntryVerified: (entryId: string) => void;
  toast: string | null;
  showToast: (msg: string) => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [dbConnected, setDbConnected] = useState(false);
  const [tournaments] = useState<TournamentRecord[]>(DEMO_TOURNAMENTS);
  const [players] = useState<PlayerRecord[]>(DEMO_PLAYERS);
  const [matches, setMatches] = useState<MatchRecord[]>(DEMO_MATCHES);
  const [courts, setCourts] = useState<CourtRecord[]>(DEMO_COURTS);
  const [adminEntries, setAdminEntries] = useState<AdminEntryRecord[]>(DEMO_ADMIN_ENTRIES);
  const [scoresheets, setScoresheets] = useState<PendingScoresheet[]>(DEMO_SCORESHEETS);
  const [pinnedPlayerId, setPinnedState] = useState<string>(
    () => localStorage.getItem('pingpong_v2_pinned') || 'p-park'
  );
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    checkV2Connection().then(({ connected }) => setDbConnected(connected));
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  const setPinnedPlayerId = (id: string) => {
    setPinnedState(id);
    localStorage.setItem('pingpong_v2_pinned', id);
    const p = players.find((x) => x.id === id);
    if (p) showToast(`⭐ [${p.name}] 선수를 내 경기 상단에 고정했습니다.`);
  };

  const approveScoresheet = (sheetId: string) => {
    const target = scoresheets.find((s) => s.id === sheetId);
    if (!target) return;
    setScoresheets((prev) =>
      prev.map((s) => (s.id === sheetId ? { ...s, status: 'confirmed' } : s))
    );
    setMatches((prev) =>
      prev.map((m) =>
        m.id === target.matchId
          ? {
              ...m,
              status: 'done',
              scoreSummary: '3 - 1',
              setScores: target.parsedSets,
              winnerSide: 1,
              proofUploaded: true,
            }
          : m
      )
    );
    setCourts((prev) =>
      prev.map((c) =>
        c.tableNo === target.tableNo
          ? { ...c, status: 'free', matchLabel: '비어 있음 (다음 경기 배정 가능)', elapsed: '-' }
          : c
      )
    );
    showToast(`✅ ${target.tableNo}번 테이블 AI 기록지 승인 완료! 대진표에 즉시 반영됨`);
  };

  const callCourt = (tableNo: number) => {
    setCourts((prev) =>
      prev.map((c) =>
        c.tableNo === tableNo
          ? { ...c, status: 'calling', matchLabel: '다음 대기 경기 호출 중!', elapsed: '방금 호출' }
          : c
      )
    );
    showToast(`🔔 ${tableNo}번 테이블 선수 호출을 TV 전광판과 모바일로 송출했습니다!`);
  };

  const markEntryVerified = (entryId: string) => {
    setAdminEntries((prev) =>
      prev.map((e) =>
        e.id === entryId
          ? { ...e, screeningFlag: 'green', screeningNote: '운영진 검토 완료 · 부수 확정' }
          : e
      )
    );
    showToast('✅ 운영진 부수 검토 및 확정이 완료되었습니다.');
  };

  return (
    <PortalContext.Provider
      value={{
        dbConnected,
        tournaments,
        players,
        matches,
        courts,
        adminEntries,
        scoresheets,
        pinnedPlayerId,
        setPinnedPlayerId,
        approveScoresheet,
        callCourt,
        markEntryVerified,
        toast,
        showToast,
      }}
    >
      {children}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-full text-sm font-bold shadow-xl whitespace-nowrap">
          {toast}
        </div>
      )}
    </PortalContext.Provider>
  );
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used inside PortalProvider');
  return ctx;
}
