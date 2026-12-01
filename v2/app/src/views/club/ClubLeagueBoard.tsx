// v2/app/src/views/club/ClubLeagueBoard.tsx
// 동호회 전용 리그전 보드 (#/club/:clubSlug)
// - 기존 대덕밸리 index.html 핵심 기능(자체 부수 · 출석 체크 · 부수 균등 조편성 · 상/하위부 분할 본선)을
//   v2 공용 컴포넌트(GroupLeagueCard, BracketTreeView, ScoreInputModal, TournamentDashboardModal, PrintCenterModal) 90% 재사용으로 구현!
// - 일반 회원: 로그인 없이 즉시 관전 / 임원진(회장·부회장·경기이사): PIN 인증 후 편집·조편성·점수 입력

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Users,
  ClipboardList,
  Trophy,
  Lock,
  Unlock,
  Shuffle,
  Dices,
  Plus,
  Printer,
  BarChart3,
  Zap,
  RotateCcw,
  ArrowLeft,
  List,
  LayoutGrid,
  Table2,
  CalendarRange,
  Check,
  X,
  UserCheck,
  BookOpen,
  QrCode,
} from 'lucide-react';
import {
  buildBalancedClubGroups,
  buildClubUpperLowerBrackets,
  buildMonthlyLevelGroups,
  CLUB_GRADE_OPTIONS,
  clubLeagueToDataset,
  DEFAULT_DAEDEOK_MEMBERS,
  gradeLabelToNum,
  remapGroupScoresAfterRosterChange,
  type ClubMember,
  type ClubOfficerRole,
} from '../../core/engine/clubLeagueEngine';
import {
  computeGroupStandings,
  computePodiumAndPlacements,
  getGroupMatchPairs,
  type GroupMatchScore,
  type RawEntry,
  type RawGroup,
} from '../../core/tournamentEngine';
import {
  checkLiveBoardsDb,
  clearBoardScoresInDb,
  deleteSingleMatchScoreFromDb,
  finalizeBoardAnalyticsToDb,
  loadBoardBySlug,
  saveBoardToDb,
  upsertBulkScoresToDb,
  upsertMatchScoreToDb,
} from '../../core/boardRepository';
import {
  deleteClubRosterMember,
  loadClubRosterFromDb,
  upsertClubRosterMember,
} from '../../core/clubRosterRepository';
import {
  getClubBySlug,
  type ClubDirectoryEntry,
} from '../../core/clubDirectoryRepository';
import {
  connectLiveRoom,
  loadLocalScores,
  saveLocalScores,
  type LiveRoomHandle,
  type LiveSyncStatus,
} from '../../core/liveSync';
import { GroupLeagueCard, GroupLeagueCompactRow } from '../../components/tournament/GroupLeagueCard';
import { BracketTreeView } from '../tournament/BracketTreeView';
import { ScoreInputModal, type ScoreModalTarget } from '../../components/tournament/ScoreInputModal';
import { TieBreakModal, type TieBreakModalTarget } from '../../components/tournament/TieBreakModal';
import { TournamentDashboardModal } from '../../components/tournament/TournamentDashboardModal';
import { PrintCenterModal } from '../../components/tournament/PrintCenterModal';
import { ClubAnalyticsDashboard } from '../../components/club/ClubAnalyticsDashboard';
import { ClubRoundRobinMatrix } from '../../components/club/ClubRoundRobinMatrix';
import { ClubMemberManagerModal } from '../../components/club/ClubMemberManagerModal';
import { HwatuDrawModal, type HwatuDrawSession } from '../../components/club/HwatuDrawModal';
import { ClubHistoryArchive } from '../../components/club/ClubHistoryArchive';
import { ClubShareQrModal } from '../../components/club/ClubShareQrModal';

const DEFAULT_CLUB_PIN = '1111';
function officerStorageKey(clubSlug: string) {
  return `pingpong_v2_club_officer_${clubSlug}`;
}

const KNOWN_CLUB_NAMES: Record<string, string> = {
  'daedeok-valley': '대덕밸리 탁구동호회',
  'tanbang-ttc': '탄방TTC 동호회',
  tikitaka: '티키타카 탁구클럽',
};

function membersStorageKey(clubSlug: string) {
  return `pingpong_v2_club_members_${clubSlug}`;
}

function loadInitialClubMembers(clubSlug: string): ClubMember[] {
  try {
    const saved = localStorage.getItem(membersStorageKey(clubSlug));
    if (saved) {
      const parsed = JSON.parse(saved) as ClubMember[];
      if (Array.isArray(parsed)) {
        // 이전 버그로 신규 동호회 로컬스토리지에 잘못 저장된 대덕밸리 기본 시드(dv-*) 자동 청소
        const isLeakedDaedeokSeed =
          clubSlug !== 'daedeok-valley' &&
          parsed.length > 0 &&
          parsed.every((m) => typeof m.id === 'string' && m.id.startsWith('dv-'));
        if (isLeakedDaedeokSeed) {
          localStorage.removeItem(membersStorageKey(clubSlug));
          return [];
        }
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  // 대덕밸리만 기본 시드 사용, 모든 신규 동호회는 0명으로 깔끔하게 시작!
  return clubSlug === 'daedeok-valley' ? DEFAULT_DAEDEOK_MEMBERS : [];
}

export function ClubLeagueBoard() {
  const { clubSlug: rawSlug } = useParams();
  const clubSlug = (rawSlug || 'daedeok-valley').trim();
  const [clubInfo, setClubInfo] = useState<ClubDirectoryEntry | null>(null);
  const clubName = clubInfo?.name || KNOWN_CLUB_NAMES[clubSlug] || `${clubSlug} 동호회`;
  const effectiveClubPin = clubInfo?.officer_pin || DEFAULT_CLUB_PIN;

  useEffect(() => {
    let cancelled = false;
    void getClubBySlug(clubSlug).then((res) => {
      if (!cancelled) setClubInfo(res.club);
    });
    return () => {
      cancelled = true;
    };
  }, [clubSlug]);

  const [matchDate, setMatchDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [leagueTitle, setLeagueTitle] = useState<string>(() => {
    const d = new Date();
    return `${d.getMonth() + 1}월 정기 리그전`;
  });

  // 동호회 회원 명단 (클럽별 100% 독립 관리 — 신규 동호회는 0명으로 시작!)
  const [members, setMembers] = useState<ClubMember[]>(() => loadInitialClubMembers(clubSlug));
  const [membersHydrated, setMembersHydrated] = useState<boolean>(false);

  // clubSlug 전환 시 해당 클럽의 독립 명단·보드 상태로 완전 초기화
  useEffect(() => {
    setMembersHydrated(false);
    const initial = loadInitialClubMembers(clubSlug);
    setMembers(initial);
    setSelectedIds(new Set());
    setGroupScores({});
    setUpperBracketScores({});
    setLowerBracketScores({});
    setManualRanksByGroup({});
    setEditingGroupNos(new Set());
    if (clubSlug !== 'daedeok-valley') {
      setGroups([]);
      if (initial.length === 0) setMainTab('setup');
    } else {
      setGroups(
        buildBalancedClubGroups(
          initial.filter((m) => m.active).slice(0, 16),
          4,
          clubName,
          'balanced'
        )
      );
    }
  }, [clubSlug]);

  useEffect(() => {
    if (!membersHydrated && clubSlug !== 'daedeok-valley' && members.length === 0) return;
    try {
      localStorage.setItem(membersStorageKey(clubSlug), JSON.stringify(members));
    } catch {
      // ignore
    }
  }, [clubSlug, members, membersHydrated]);

  // 클럽별 독립 회원 명단 DB 동기화 (`pingpong_v2.club_roster` · 대덕밸리는 `pingpong.players` 읽기 전용 fallback)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await loadClubRosterFromDb(clubSlug);
      if (cancelled) return;
      setRosterDbConnected(res.rosterDbConnected);
      if (res.members.length > 0) {
        setMembers(res.members);
      } else if (res.rosterDbConnected && clubSlug !== 'daedeok-valley') {
        // DB 연결 시 신규 동호회에 등록된 회원이 없으면 빈 명단 유지 (오염 방지)
        setMembers([]);
      }
      setMembersHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [clubSlug]);

  // 임원(회장·부회장·경기이사) 인증 상태 — 클럽별 독립 세션 유지!
  const [officerRole, setOfficerRole] = useState<ClubOfficerRole | null>(() => {
    try {
      const saved = localStorage.getItem(officerStorageKey(clubSlug)) as ClubOfficerRole | null;
      return saved === '회장' || saved === '부회장' || saved === '경기이사' ? saved : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      const saved = localStorage.getItem(officerStorageKey(clubSlug)) as ClubOfficerRole | null;
      setOfficerRole(saved === '회장' || saved === '부회장' || saved === '경기이사' ? saved : null);
    } catch {
      setOfficerRole(null);
    }
  }, [clubSlug]);
  const isOfficer = officerRole !== null;

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinRolePick, setPinRolePick] = useState<ClubOfficerRole>('경기이사');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // 출석 체크 & 조편성 상태 (초기 선택 0명 — 실제 체크한 회원만 정확히 카운트)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [memberSort, setMemberSort] = useState<'name' | 'grade'>('name');
  const [hwatuSession, setHwatuSession] = useState<HwatuDrawSession | null>(null);
  const [groupCount, setGroupCount] = useState<number>(4);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberGrade, setNewMemberGrade] = useState('5부');
  const [showInactive, setShowInactive] = useState(false);

  // 현재 진행 중인 조편성 & 스코어 (신규 동호회는 빈 조편성으로 시작!)
  const [groups, setGroups] = useState<RawGroup[]>(() =>
    clubSlug === 'daedeok-valley'
      ? buildBalancedClubGroups(
          members.filter((m) => m.active).slice(0, 16),
          4,
          clubName,
          'balanced'
        )
      : []
  );
  const [groupScores, setGroupScores] = useState<Record<string, GroupMatchScore>>({});
  const [upperBracketScores, setUpperBracketScores] = useState<Record<string, GroupMatchScore>>({});
  const [lowerBracketScores, setLowerBracketScores] = useState<Record<string, GroupMatchScore>>({});
  // 예선 완전 동률 시 수동 순위 확정 (groupNo -> { entryId -> rank })
  const [manualRanksByGroup, setManualRanksByGroup] = useState<
    Record<number, Record<string, number>>
  >({});

  // UI 탭 & 모달 상태
  const [mainTab, setMainTab] = useState<'setup' | 'group' | 'bracket' | 'history' | 'dashboard'>('group');
  const [showInlineBrackets, setShowInlineBrackets] = useState<boolean>(false);
  const [groupViewMode, setGroupViewMode] = useState<'matrix' | 'compact' | 'cards'>('matrix');
  const [expandedGroups, setExpandedGroups] = useState<Record<number, boolean>>({});
  const [scoreModal, setScoreModal] = useState<ScoreModalTarget | null>(null);
  const [tieBreakModal, setTieBreakModal] = useState<TieBreakModalTarget | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  // 리그전표 실시간 수정 모달 (조 이동/제외 & 대기 회원/게스트 조에 추가)
  const [movePlayerModal, setMovePlayerModal] = useState<{
    fromGroupNo: number;
    entry: RawEntry;
  } | null>(null);
  const [addPlayerGroupNo, setAddPlayerGroupNo] = useState<number | null>(null);
  const [quickGuestName, setQuickGuestName] = useState('');
  const [quickGuestGrade, setQuickGuestGrade] = useState('5부');
  // 조별 조편성 수정 모드 상태 (해당 조만 점수 입력 잠금 + 선수 이동/추가 활성)
  const [editingGroupNos, setEditingGroupNos] = useState<Set<number>>(() => new Set());
  // 예선 미완료 시 상·하위부 본선 시작 차단 안내 팝업
  const [bracketGuardModal, setBracketGuardModal] = useState<{
    title: string;
    items: string[];
  } | null>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [rosterDbConnected, setRosterDbConnected] = useState(false);
  const [dbConnected, setDbConnected] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveSyncStatus>({
    connected: false,
    hostCount: 0,
    lastSyncedAt: null,
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const boardSlug = `club-${clubSlug}-${matchDate.replace(/-/g, '')}`;
  const liveRoomRef = useRef<LiveRoomHandle | null>(null);
  const boardEnsuredRef = useRef<Set<string>>(new Set());
  const pendingModalRef = useRef<ScoreModalTarget | null>(null);

  const flash = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  // 공용 dataset 포맷 (대시보드·인쇄·DB 저장 100% 재사용!)
  const dataset = useMemo(
    () => clubLeagueToDataset(clubName, leagueTitle, matchDate, groups),
    [clubName, leagueTitle, matchDate, groups]
  );

  // 상위부 / 하위부 본선 토너먼트 자동 생성! (완전 동률 수동 확정 순위까지 반영)
  const splitBrackets = useMemo(
    () =>
      buildClubUpperLowerBrackets(
        groups,
        groupScores,
        upperBracketScores,
        lowerBracketScores,
        manualRanksByGroup
      ),
    [groups, groupScores, upperBracketScores, lowerBracketScores, manualRanksByGroup]
  );

  // 완전 동률 수동 순위 확정 핸들러 (index.html openRankPortal과 동일: 같은 조 중복 순위 자동 정리)
  const handleSelectManualRank = (groupNo: number, entryId: string, rank: number | null) => {
    if (!isOfficer) {
      setPinModalOpen(true);
      return;
    }
    setManualRanksByGroup((prev) => {
      const cur = { ...(prev[groupNo] || {}) };
      if (rank === null) {
        delete cur[entryId];
      } else {
        for (const [eid, rk] of Object.entries(cur)) {
          if (eid !== entryId && rk === rank) delete cur[eid];
        }
        cur[entryId] = rank;
      }
      return { ...prev, [groupNo]: cur };
    });
    flash(rank === null ? '↩️ 수동 순위 확정을 해제했습니다.' : `✅ ${groupNo}조 순위를 ${rank}위로 확정했습니다.`);
  };

  // 리그전표 수정 공통 적용 (나머지 선수 점수 100% 보존 + DB·실시간 동기화)
  const applyRosterChange = async (
    nextGroups: RawGroup[],
    affectedGroupNos: number[],
    toastMessage: string
  ) => {
    const nextScores = remapGroupScoresAfterRosterChange(groups, nextGroups, groupScores);
    setGroups(nextGroups);
    setGroupScores(nextScores);

    // 변경된 조의 수동 동률 확정만 초기화 (다른 조는 유지)
    setManualRanksByGroup((prev) => {
      const next = { ...prev };
      affectedGroupNos.forEach((gNo) => delete next[gNo]);
      return next;
    });

    // 출석 체크 선택 상태도 현재 조 배정 인원과 동기화
    const assignedIds = new Set<string>();
    nextGroups.forEach((g) => g.entries.forEach((e) => assignedIds.add(e.id)));
    setSelectedIds(assignedIds);

    const nextDs = clubLeagueToDataset(clubName, leagueTitle, matchDate, nextGroups);
    liveRoomRef.current?.broadcastFullScores(
      { 'club-main': nextScores },
      { 'club-main': mergedBracketScores }
    );
    saveLocalScores(boardSlug, { 'club-main': nextScores }, { 'club-main': mergedBracketScores });

    if (dbConnected) {
      await saveBoardToDb({
        slug: boardSlug,
        dataset: nextDs,
        matchDate,
        location: clubName,
        tournamentType: 'club_league',
        clubSlug,
      });
      await clearBoardScoresInDb(boardSlug);
      await upsertBulkScoresToDb(
        boardSlug,
        { 'club-main': nextScores },
        { 'club-main': mergedBracketScores }
      );
      boardEnsuredRef.current.add(boardSlug);
    }
    flash(toastMessage);
  };

  // 선수 다른 조로 이동 또는 대기 명단으로 제외 (toGroupNo === null -> 제외)
  const handleMovePlayer = async (
    entry: RawEntry,
    fromGroupNo: number,
    toGroupNo: number | null
  ) => {
    if (!isOfficer) {
      setPinModalOpen(true);
      return;
    }
    if (toGroupNo === fromGroupNo) return;

    const nextGroups = groups.map((g) => {
      if (g.groupNo === fromGroupNo) {
        return { ...g, entries: g.entries.filter((e) => e.id !== entry.id) };
      }
      if (toGroupNo !== null && g.groupNo === toGroupNo) {
        const already = g.entries.some((e) => e.id === entry.id);
        const merged = already ? g.entries : [...g.entries, entry];
        return {
          ...g,
          entries: [...merged].sort(
            (a, b) => gradeLabelToNum(a.grade) - gradeLabelToNum(b.grade)
          ),
        };
      }
      return g;
    });

    const affected = toGroupNo !== null ? [fromGroupNo, toGroupNo] : [fromGroupNo];
    setMovePlayerModal(null);
    await applyRosterChange(
      nextGroups,
      affected,
      toGroupNo === null
        ? `↩️ ${entry.name} 선수를 ${fromGroupNo}조에서 대기 명단으로 이동했습니다.`
        : `🔀 ${entry.name} 선수를 ${fromGroupNo}조 → ${toGroupNo}조로 이동했습니다.`
    );
  };

  // 대기 회원 또는 당일 게스트를 특정 조에 추가
  const handleAddMemberToGroup = async (groupNo: number, member: ClubMember) => {
    if (!isOfficer) {
      setPinModalOpen(true);
      return;
    }
    const newEntry: RawEntry = {
      id: member.id,
      name: member.name,
      club: clubName,
      grade: member.grade,
    };
    const nextGroups = groups.map((g) => {
      if (g.groupNo !== groupNo) return g;
      if (g.entries.some((e) => e.id === member.id)) return g;
      const merged = [...g.entries, newEntry].sort(
        (a, b) => gradeLabelToNum(a.grade) - gradeLabelToNum(b.grade)
      );
      return { ...g, entries: merged };
    });

    setAddPlayerGroupNo(null);
    await applyRosterChange(
      nextGroups,
      [groupNo],
      `➕ ${member.name}(${member.grade}) 선수를 ${groupNo}조에 추가했습니다.`
    );
  };

  const handleAddQuickGuestToGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addPlayerGroupNo) return;
    const nm = quickGuestName.trim();
    if (!nm) return;
    const existing = members.find((m) => m.name === nm);
    const targetMember: ClubMember = existing || {
      id: `m-${Date.now()}`,
      name: nm,
      grade: quickGuestGrade,
      gradeNum: gradeLabelToNum(quickGuestGrade),
      active: true,
    };
    if (!existing) {
      setMembers((prev) => [...prev, targetMember]);
    }
    setQuickGuestName('');
    await handleAddMemberToGroup(addPlayerGroupNo, targetMember);
  };

  // 현재 어느 조에도 배정되지 않은 대기 회원 목록
  const unassignedMembers = useMemo(() => {
    const assignedIds = new Set<string>();
    groups.forEach((g) => g.entries.forEach((e) => assignedIds.add(e.id)));
    return members
      .filter((m) => !assignedIds.has(m.id))
      .sort((a, b) => a.gradeNum - b.gradeNum || a.name.localeCompare(b.name, 'ko'));
  }, [groups, members]);

  const upperPodium = useMemo(
    () => computePodiumAndPlacements(splitBrackets.upper.rounds).podium,
    [splitBrackets.upper.rounds]
  );
  const lowerPodium = useMemo(
    () => computePodiumAndPlacements(splitBrackets.lower.rounds).podium,
    [splitBrackets.lower.rounds]
  );

  const upperByeCount = Math.max(0, splitBrackets.upper.bracketSize - splitBrackets.upperCount);
  const lowerByeCount = Math.max(0, splitBrackets.lower.bracketSize - splitBrackets.lowerCount);

  /** 대덕밸리 시그니처: 상단 [🏆 최종 결과 발표] + 하단 [좌 상위(→) / 우 하위(←)] 2단 대칭 본선 */
  const renderClubSplitBracketsSection = () => {
    const hasAnyResult = Boolean(
      upperPodium.champion ||
        upperPodium.semis.length > 0 ||
        lowerPodium.champion ||
        lowerPodium.semis.length > 0
    );

    const renderPodiumColumn = (
      title: string,
      accentClass: string,
      podium: typeof upperPodium
    ) => (
      <div className="bg-white rounded-xl border border-amber-200/80 p-3.5 shadow-2xs space-y-2">
        <div className={`text-xs font-black text-center pb-1.5 border-b border-slate-100 ${accentClass}`}>
          {title}
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center gap-2.5 bg-amber-50/80 rounded-lg px-3 py-1.5">
            <span className="text-[11px] font-black text-amber-800 w-16 shrink-0">
              {podium.coChampions?.length === 2 ? '🏆 공동우승' : '🏆 우승'}
            </span>
            <span className="text-sm font-black text-slate-950 truncate">
              {podium.coChampions?.length === 2
                ? `${podium.coChampions[0].name} · ${podium.coChampions[1].name}`
                : podium.champion
                ? `${podium.champion.name}${podium.champion.grade ? ` (${podium.champion.grade})` : ''}`
                : '-'}
            </span>
          </div>
          {!(podium.coChampions?.length === 2) && (
            <div className="flex items-center gap-2.5 bg-slate-50 rounded-lg px-3 py-1.5">
              <span className="text-[11px] font-black text-slate-600 w-16 shrink-0">🥈 준우승</span>
              <span className="text-xs font-extrabold text-slate-800 truncate">
                {podium.runnerUp
                  ? `${podium.runnerUp.name}${podium.runnerUp.grade ? ` (${podium.runnerUp.grade})` : ''}`
                  : '-'}
              </span>
            </div>
          )}
          <div className="flex items-center gap-2.5 px-3 py-1">
            <span className="text-[11px] font-black text-emerald-700 w-16 shrink-0">🥉 공동 3등</span>
            <span className="text-xs font-bold text-slate-700 truncate">
              {podium.semis.length > 0 ? podium.semis.map((e) => e.name).join(', ') : '-'}
            </span>
          </div>
        </div>
      </div>
    );

    return (
      <div className="space-y-4">
        {/* 🏆 최종 결과 발표 통합 카드 */}
        {hasAnyResult && (
          <div className="max-w-3xl mx-auto rounded-2xl border-2 border-amber-300 bg-gradient-to-b from-amber-50/90 to-yellow-50/60 p-4 shadow-sm space-y-3">
            <div className="text-center text-sm md:text-base font-black text-slate-900">
              🏆 최종 결과 발표 🏆
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {renderPodiumColumn('상위 토너먼트', 'text-amber-700', upperPodium)}
              {renderPodiumColumn('하위 토너먼트', 'text-blue-700', lowerPodium)}
            </div>
          </div>
        )}

        <div className="text-center text-sm font-black text-slate-800">🏆 본선 토너먼트</div>

        {/* 좌: 상위 토너먼트 (좌→우) | 우: 하위 토너먼트 (우→좌 미러링) — 아이패드 가로(lg:1024px+)부터 2단 대칭! */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          <BracketTreeView
            rounds={splitBrackets.upper.rounds}
            champion={splitBrackets.upper.champion}
            eventType="singles"
            forcedDirection="ltr"
            sublineMode="groupRank"
            compactTitle={`🏆 상위 토너먼트 (${splitBrackets.upper.bracketSize}강, BYE ${upperByeCount}개)`}
            onSelectMatch={(m) =>
              requestScore({
                kind: 'bracket',
                key: m.matchId,
                title: `상위 토너먼트 ${m.roundName} ${m.matchNo}경기 결과 입력`,
                p1Label: m.slot1.entry!.name,
                p2Label: m.slot2.entry!.name,
                isFinal: m.roundName === '결승',
              })
            }
          />

          {splitBrackets.lowerCount >= 2 && (
            <BracketTreeView
              rounds={splitBrackets.lower.rounds}
              champion={splitBrackets.lower.champion}
              eventType="singles"
              forcedDirection="rtl"
              sublineMode="groupRank"
              compactTitle={`🥈 하위 토너먼트 (${splitBrackets.lower.bracketSize}강, BYE ${lowerByeCount}개)`}
              onSelectMatch={(m) =>
                requestScore({
                  kind: 'bracket',
                  key: m.matchId,
                  title: `하위 토너먼트 ${m.roundName} ${m.matchNo}경기 결과 입력`,
                  p1Label: m.slot1.entry!.name,
                  p2Label: m.slot2.entry!.name,
                  isFinal: m.roundName === '결승',
                })
              }
            />
          )}
        </div>
      </div>
    );
  };

  // 모든 본선 스코어 통합 맵 (U-R1-1, L-R1-1 키가 이미 분리되어 충돌 0%)
  const mergedBracketScores = useMemo(
    () => ({ ...upperBracketScores, ...lowerBracketScores }),
    [upperBracketScores, lowerBracketScores]
  );

  const latestRef = useRef({
    groupScoresByDiv: { 'club-main': groupScores },
    bracketScoresByDiv: { 'club-main': mergedBracketScores },
    updatedAt: 0,
  });
  latestRef.current.groupScoresByDiv = { 'club-main': groupScores };
  latestRef.current.bracketScoresByDiv = { 'club-main': mergedBracketScores };

  // Supabase DB 연결 & 해당 날짜 동호회 리그 자동 로드
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const health = await checkLiveBoardsDb();
      if (cancelled) return;
      setDbConnected(health.connected);
      if (!health.connected) return;

      const loaded = await loadBoardBySlug(boardSlug);
      if (cancelled) return;
      if (loaded.ok && loaded.data) {
        boardEnsuredRef.current.add(boardSlug);
        const div0 = loaded.data.dataset.divisions[0];
        if (div0?.groups?.length) {
          setGroups(div0.groups);
        }
        const gMap = loaded.data.groupScoresByDiv['club-main'] || {};
        const bMap = loaded.data.bracketScoresByDiv['club-main'] || {};
        const uMap: Record<string, GroupMatchScore> = {};
        const lMap: Record<string, GroupMatchScore> = {};
        for (const [k, v] of Object.entries(bMap)) {
          if (k.startsWith('L-')) lMap[k] = v;
          else uMap[k] = v;
        }
        setGroupScores(gMap);
        setUpperBracketScores(uMap);
        setLowerBracketScores(lMap);
        saveLocalScores(boardSlug, { 'club-main': gMap }, { 'club-main': bMap });
        flash(`☁️ ${matchDate} 저장된 동호회 리그를 DB에서 불러왔습니다.`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [boardSlug, matchDate]);

  // Supabase Realtime 실시간 동기화
  useEffect(() => {
    const saved = loadLocalScores(boardSlug);
    if (saved) {
      const gMap = saved.groupScoresByDiv['club-main'] || {};
      const bMap = saved.bracketScoresByDiv['club-main'] || {};
      const uMap: Record<string, GroupMatchScore> = {};
      const lMap: Record<string, GroupMatchScore> = {};
      for (const [k, v] of Object.entries(bMap)) {
        if (k.startsWith('L-')) lMap[k] = v;
        else uMap[k] = v;
      }
      setGroupScores(gMap);
      setUpperBracketScores(uMap);
      setLowerBracketScores(lMap);
    }

    const handle = connectLiveRoom(
      boardSlug,
      isOfficer,
      () => ({
        groupScoresByDiv: latestRef.current.groupScoresByDiv,
        bracketScoresByDiv: latestRef.current.bracketScoresByDiv,
        updatedAt: latestRef.current.updatedAt,
        senderId: '',
      }),
      (remote) => {
        const gMap = remote.groupScoresByDiv['club-main'] || {};
        const bMap = remote.bracketScoresByDiv['club-main'] || {};
        const uMap: Record<string, GroupMatchScore> = {};
        const lMap: Record<string, GroupMatchScore> = {};
        for (const [k, v] of Object.entries(bMap)) {
          if (k.startsWith('L-')) lMap[k] = v;
          else uMap[k] = v;
        }
        setGroupScores(gMap);
        setUpperBracketScores(uMap);
        setLowerBracketScores(lMap);
        flash('🔄 임원진 입력 점수가 실시간 반영되었습니다');
      },
      (delta) => {
        if (delta.kind === 'group') {
          setGroupScores((prev) => ({ ...prev, [delta.matchKey]: delta.score }));
        } else if (delta.matchKey.startsWith('L-')) {
          setLowerBracketScores((prev) => ({ ...prev, [delta.matchKey]: delta.score }));
        } else {
          setUpperBracketScores((prev) => ({ ...prev, [delta.matchKey]: delta.score }));
        }
        flash(`🔄 실시간 점수 반영 (${delta.score.s1} : ${delta.score.s2})`);
      },
      (status) => setLiveStatus(status)
    );
    liveRoomRef.current = handle;
    return () => {
      handle.disconnect();
      liveRoomRef.current = null;
    };
  }, [boardSlug, isOfficer]);

  const ensureBoardInDb = async (ds = dataset): Promise<boolean> => {
    if (!dbConnected) return false;
    if (boardEnsuredRef.current.has(boardSlug)) return true;
    const saved = await saveBoardToDb({
      slug: boardSlug,
      dataset: ds,
      matchDate,
      location: clubName,
      tournamentType: 'club_league',
      clubSlug,
    });
    if (saved.ok) {
      boardEnsuredRef.current.add(boardSlug);
      return true;
    }
    return false;
  };

  // 임원 PIN 인증 (동호회별 전용 PIN 검증!)
  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === effectiveClubPin) {
      setOfficerRole(pinRolePick);
      try {
        localStorage.setItem(officerStorageKey(clubSlug), pinRolePick);
      } catch {
        // ignore
      }
      setPinModalOpen(false);
      setPinInput('');
      setPinError('');
      flash(`🔓 ${clubName} ${pinRolePick} 모드로 전환되었습니다.`);
      if (pendingModalRef.current) {
        setScoreModal(pendingModalRef.current);
        pendingModalRef.current = null;
      }
    } else {
      setPinError(`${clubName} 임원 PIN 번호가 일치하지 않습니다.`);
    }
  };

  const logoutOfficer = () => {
    setOfficerRole(null);
    setEditingGroupNos(new Set());
    try {
      localStorage.removeItem(officerStorageKey(clubSlug));
    } catch {
      // ignore
    }
    flash('🔒 관전 전용 모드로 전환되었습니다.');
  };

  // 회원 관리 (클럽별 DB `pingpong_v2.club_roster` 즉시 동기화)
  const addMemberDirect = (rawName: string, grade: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    if (members.some((m) => m.name === clean)) {
      flash('이미 등록된 회원 이름입니다.');
      return;
    }
    const added: ClubMember = {
      id: `${clubSlug}::${clean}`,
      name: clean,
      grade,
      gradeNum: gradeLabelToNum(grade),
      active: true,
    };
    setMembers((prev) => [added, ...prev]);
    setSelectedIds((prev) => new Set([...prev, added.id]));
    if (rosterDbConnected) {
      void upsertClubRosterMember(clubSlug, added, members.length + 1);
    }
    flash(`✅ ${clean} (${grade}) 회원이 추가되었습니다.`);
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    addMemberDirect(newMemberName, newMemberGrade);
    setNewMemberName('');
  };

  const updateMemberGrade = (id: string, nextGrade: string) => {
    const target = members.find((m) => m.id === id);
    if (!target) return;
    const updated: ClubMember = {
      ...target,
      grade: nextGrade,
      gradeNum: gradeLabelToNum(nextGrade),
    };
    setMembers((prev) => prev.map((m) => (m.id === id ? updated : m)));
    if (rosterDbConnected) {
      void upsertClubRosterMember(clubSlug, updated);
    }
    flash(`✅ ${target.name} 회원 부수 → ${nextGrade} 변경 완료`);
  };

  const toggleMemberActive = (id: string) => {
    const target = members.find((m) => m.id === id);
    if (!target) return;
    const updated: ClubMember = { ...target, active: !target.active };
    setMembers((prev) => prev.map((m) => (m.id === id ? updated : m)));
    if (rosterDbConnected) {
      void upsertClubRosterMember(clubSlug, updated);
    }
    flash(
      updated.active
        ? `▶️ ${target.name} 회원이 활동 회원으로 복귀했습니다.`
        : `⏸️ ${target.name} 회원이 쉬는(휴면) 회원으로 전환되었습니다.`
    );
  };

  const deleteMemberById = (id: string) => {
    const target = members.find((m) => m.id === id);
    if (!target) return;
    setMembers((prev) => prev.filter((m) => m.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (rosterDbConnected) {
      void deleteClubRosterMember(clubSlug, target.name);
    }
    flash(`🗑️ ${target.name} 회원이 명단에서 삭제되었습니다.`);
  };

  const toggleAttendee = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 조편성 최종 확정 + DB 저장
  const commitDrawnGroups = async (
    nextGroups: RawGroup[],
    modeLabel: string,
    overrideTitle?: string
  ) => {
    const nextTitle = overrideTitle || leagueTitle;
    if (overrideTitle) setLeagueTitle(overrideTitle);

    setGroups(nextGroups);
    setGroupScores({});
    setUpperBracketScores({});
    setLowerBracketScores({});
    setManualRanksByGroup({});
    setEditingGroupNos(new Set());
    setExpandedGroups({});
    setMainTab('group');

    const totalPlayers = nextGroups.reduce((sum, g) => sum + g.entries.length, 0);
    const nextDs = clubLeagueToDataset(clubName, nextTitle, matchDate, nextGroups);
    boardEnsuredRef.current.delete(boardSlug);
    if (dbConnected) {
      await clearBoardScoresInDb(boardSlug);
      await saveBoardToDb({
        slug: boardSlug,
        dataset: nextDs,
        matchDate,
        location: clubName,
        tournamentType: 'club_league',
        clubSlug,
      });
      boardEnsuredRef.current.add(boardSlug);
    }
    saveLocalScores(boardSlug, { 'club-main': {} }, { 'club-main': {} });
    flash(`✅ ${totalPlayers}명 → ${nextGroups.length}개 조 (${modeLabel}) 조편성 & DB 저장 완료!`);
  };

  // 자동 조편성 실행 (부수 균등 / 완전 랜덤 -> 🎴 고스톱 화투 뽑기 연출! / 월례대회 부수별 -> 즉시 배정)
  const runClubAutoDraw = async (mode: 'balanced' | 'random' | 'monthly') => {
    if (!isOfficer) {
      setPinModalOpen(true);
      return;
    }
    const attendees = members.filter((m) => selectedIds.has(m.id));
    if (attendees.length < 4) {
      alert('최소 4명 이상 출석 체크해 주세요!');
      return;
    }
    const nextGroups =
      mode === 'monthly'
        ? buildMonthlyLevelGroups(attendees, groupCount, clubName)
        : buildBalancedClubGroups(attendees, groupCount, clubName, mode);

    if (mode === 'monthly') {
      const nextTitle = `${new Date(matchDate).getMonth() + 1}월 월례대회 (부수별)`;
      await commitDrawnGroups(nextGroups, '월례대회 부수별', nextTitle);
      return;
    }

    // 부수 균등 & 완전 랜덤 -> 🎴 화투 조 뽑기! (배정된 조는 유지하되 뽑기 순서만 랜덤 셔플)
    const queue: { entry: RawEntry; targetGroupNo: number }[] = [];
    nextGroups.forEach((g) => {
      g.entries.forEach((entry) => queue.push({ entry, targetGroupNo: g.groupNo }));
    });
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    const modeLabel = mode === 'balanced' ? '부수 균등' : '완전 랜덤';
    setHwatuSession({ modeLabel, groups: nextGroups, queue });
  };

  // 조별 조편성 수정 모드 토글
  const toggleEditGroupRoster = (groupNo: number) => {
    if (!isOfficer) {
      setPinModalOpen(true);
      return;
    }
    setEditingGroupNos((prev) => {
      const next = new Set(prev);
      if (next.has(groupNo)) {
        next.delete(groupNo);
        flash(`✅ ${groupNo}조 조편성 완료! 이제 점수를 입력할 수 있습니다.`);
      } else {
        next.add(groupNo);
        flash(`🛠️ ${groupNo}조 조편성 수정 모드 — 선수 이름을 클릭해 이동하거나 추가할 수 있습니다.`);
      }
      return next;
    });
  };

  // 스코어 입력/삭제
  const requestScore = (target: ScoreModalTarget) => {
    if (target.kind === 'group') {
      const gNo = Number(target.key.split(':')[0]);
      if (editingGroupNos.has(gNo)) {
        flash(`🔒 ${gNo}조 조편성 수정 중입니다. 먼저 [✅ 조편성 완료] 버튼을 눌러주세요!`);
        return;
      }
    }
    if (!isOfficer) {
      pendingModalRef.current = target;
      setPinInput('');
      setPinError('');
      setPinModalOpen(true);
      return;
    }
    setScoreModal(target);
  };

  const applyScore = (s1: number, s2: number) => {
    if (!scoreModal || !isOfficer) return;
    if (scoreModal.kind === 'group') {
      const nextG = { ...groupScores, [scoreModal.key]: { s1, s2 } };
      setGroupScores(nextG);
      liveRoomRef.current?.broadcastScoreDelta(
        'club-main',
        'group',
        scoreModal.key,
        { s1, s2 },
        { 'club-main': nextG },
        { 'club-main': mergedBracketScores }
      );
      if (dbConnected) {
        void ensureBoardInDb().then((ok) => {
          if (ok) void upsertMatchScoreToDb(boardSlug, 'club-main', 'group', scoreModal.key, { s1, s2 });
        });
      }
    } else if (scoreModal.key.startsWith('L-')) {
      const nextL = { ...lowerBracketScores, [scoreModal.key]: { s1, s2 } };
      setLowerBracketScores(nextL);
      const nextB = { ...upperBracketScores, ...nextL };
      liveRoomRef.current?.broadcastScoreDelta(
        'club-main',
        'bracket',
        scoreModal.key,
        { s1, s2 },
        { 'club-main': groupScores },
        { 'club-main': nextB }
      );
      if (dbConnected) {
        void ensureBoardInDb().then((ok) => {
          if (ok) void upsertMatchScoreToDb(boardSlug, 'club-main', 'bracket', scoreModal.key, { s1, s2 });
        });
      }
    } else {
      const nextU = { ...upperBracketScores, [scoreModal.key]: { s1, s2 } };
      setUpperBracketScores(nextU);
      const nextB = { ...nextU, ...lowerBracketScores };
      liveRoomRef.current?.broadcastScoreDelta(
        'club-main',
        'bracket',
        scoreModal.key,
        { s1, s2 },
        { 'club-main': groupScores },
        { 'club-main': nextB }
      );
      if (dbConnected) {
        void ensureBoardInDb().then((ok) => {
          if (ok) void upsertMatchScoreToDb(boardSlug, 'club-main', 'bracket', scoreModal.key, { s1, s2 });
        });
      }
    }
    setScoreModal(null);
  };

  const deleteCurrentScore = () => {
    if (!scoreModal || !isOfficer) return;
    if (scoreModal.kind === 'group') {
      const nextG = { ...groupScores };
      delete nextG[scoreModal.key];
      setGroupScores(nextG);
      liveRoomRef.current?.broadcastFullScores({ 'club-main': nextG }, { 'club-main': mergedBracketScores });
    } else if (scoreModal.key.startsWith('L-')) {
      const nextL = { ...lowerBracketScores };
      delete nextL[scoreModal.key];
      setLowerBracketScores(nextL);
      liveRoomRef.current?.broadcastFullScores(
        { 'club-main': groupScores },
        { 'club-main': { ...upperBracketScores, ...nextL } }
      );
    } else {
      const nextU = { ...upperBracketScores };
      delete nextU[scoreModal.key];
      setUpperBracketScores(nextU);
      liveRoomRef.current?.broadcastFullScores(
        { 'club-main': groupScores },
        { 'club-main': { ...nextU, ...lowerBracketScores } }
      );
    }
    if (dbConnected) {
      void deleteSingleMatchScoreFromDb(boardSlug, 'club-main', scoreModal.kind, scoreModal.key);
    }
    setScoreModal(null);
    flash('🗑️ 해당 경기 점수가 초기화되었습니다.');
  };

  // 테스트용: 예선 전체 자동 채우기
  const simulateClubGroups = () => {
    if (!isOfficer) return;
    const presets: GroupMatchScore[] = [
      { s1: 3, s2: 0 },
      { s1: 3, s2: 1 },
      { s1: 3, s2: 2 },
      { s1: 0, s2: 3 },
      { s1: 1, s2: 3 },
      { s1: 2, s2: 3 },
    ];
    const nextG: Record<string, GroupMatchScore> = {};
    groups.forEach((g) => {
      getGroupMatchPairs(g).forEach((p) => {
        nextG[p.matchKey] = presets[Math.floor(Math.random() * presets.length)];
      });
    });
    setGroupScores(nextG);
    setUpperBracketScores({});
    setLowerBracketScores({});
    setManualRanksByGroup({});
    liveRoomRef.current?.broadcastFullScores({ 'club-main': nextG }, { 'club-main': {} });
    if (dbConnected) {
      void ensureBoardInDb().then((ok) => {
        if (ok) void upsertBulkScoresToDb(boardSlug, { 'club-main': nextG }, { 'club-main': {} });
      });
    }
    flash('⚡ 예선 전체 경기 점수가 자동 입력되었습니다! 상위부/하위부 본선을 확인해 보세요.');
  };

  const resetAllScores = () => {
    if (!isOfficer) return;
    setGroupScores({});
    setUpperBracketScores({});
    setLowerBracketScores({});
    setManualRanksByGroup({});
    liveRoomRef.current?.broadcastFullScores({ 'club-main': {} }, { 'club-main': {} });
    if (dbConnected) void clearBoardScoresInDb(boardSlug);
    flash('🔄 오늘 리그전 점수가 초기화되었습니다.');
  };

  const completedGroupsCount = useMemo(
    () =>
      groups.filter((g) => computeGroupStandings(g, groupScores, Math.round(g.entries.length / 2)).isComplete)
        .length,
    [groups, groupScores]
  );

  // 모든 조 예선 완료 + 완전 동률 수동 확정 + 조편성 수정 완료 여부 검증
  const validateReadyForBrackets = (): boolean => {
    const items: string[] = [];

    if (editingGroupNos.size > 0) {
      const list = Array.from(editingGroupNos).sort((a, b) => a - b);
      items.push(`조편성 수정 중인 조가 있습니다 (${list.map((n) => `${n}조`).join(', ')}) — 먼저 [✅ 조편성 완료]를 눌러주세요.`);
    }

    groups.forEach((g) => {
      const upperCut = Math.round(g.entries.length / 2);
      const res = computeGroupStandings(g, groupScores, upperCut, manualRanksByGroup[g.groupNo]);
      if (!res.isComplete) {
        const remain = res.totalMatches - res.completedCount;
        items.push(`${g.groupNo}조: 아직 ${remain}경기 남음 (${res.completedCount}/${res.totalMatches}경기 완료)`);
      } else if (res.hasUnresolvedTie) {
        items.push(`${g.groupNo}조: 완전 동률(공동 순위) 발생 — 순위 배지를 눌러 수동 확정해 주세요.`);
      }
    });

    if (items.length > 0) {
      setBracketGuardModal({
        title: '아직 상·하위부 본선을 시작할 수 없습니다',
        items,
      });
      return false;
    }
    return true;
  };

  const allGroupsReadyForBrackets =
    groups.length > 0 &&
    editingGroupNos.size === 0 &&
    completedGroupsCount === groups.length &&
    groups.every(
      (g) =>
        !computeGroupStandings(
          g,
          groupScores,
          Math.round(g.entries.length / 2),
          manualRanksByGroup[g.groupNo]
        ).hasUnresolvedTie
    );

  // 실제 등록 회원 기준 정확한 선택 인원 카운트 (유령 ID 카운트 방지)
  const selectedCount = useMemo(
    () => members.filter((m) => selectedIds.has(m.id)).length,
    [members, selectedIds]
  );

  const visibleMembers = useMemo(() => {
    const filtered = members.filter((m) => showInactive || m.active);
    return [...filtered].sort((a, b) => {
      if (memberSort === 'grade') {
        if (a.gradeNum !== b.gradeNum) return a.gradeNum - b.gradeNum;
      }
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [members, showInactive, memberSort]);

  // 미승인(승인 대기 · 반려 · 정지) 동호회 접근 차단 안내
  if (clubInfo && clubInfo.status !== 'active') {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl border-2 border-amber-300 shadow-lg p-7 max-w-md w-full text-center space-y-4">
          <div className="text-3xl">{clubInfo.status === 'pending' ? '⏳' : '🔒'}</div>
          <h1 className="text-lg font-black text-slate-900">
            {clubInfo.name} —{' '}
            {clubInfo.status === 'pending'
              ? '관리자 승인 대기 중입니다'
              : clubInfo.status === 'rejected'
              ? '가입 신청이 반려되었습니다'
              : '운영이 일시 정지되었습니다'}
          </h1>
          <p className="text-xs font-semibold text-slate-600 leading-relaxed">
            최고 관리자가 승인하면 즉시 이 주소(<code>#/club/{clubSlug}</code>)에서 동호회 리그전
            시스템을 사용하실 수 있습니다.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link
              to="/clubs"
              className="h-10 px-5 rounded-xl bg-slate-900 text-white text-xs font-black inline-flex items-center"
            >
              동호회 포털로 돌아가기
            </Link>
            <Link
              to="/super-admin"
              className="h-10 px-4 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-black inline-flex items-center"
            >
              관리자 승인 콘솔
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      {/* Header (모바일 2줄 컴팩트 · 아이패드/PC 1줄) */}
      <header className="md:sticky md:top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-2.5 sm:px-4 py-2 sm:py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to="/clubs"
              className="h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] sm:text-xs font-black inline-flex items-center gap-1 shrink-0"
              title="전국 동호회 목록 및 가입 신청"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">동호회 목록</span>
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base md:text-lg font-black text-slate-900 truncate">
                  🏠 {clubName}
                </h1>
                <span className="text-[10px] sm:text-[11px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                  {leagueTitle} · {matchDate}
                </span>
                <span
                  className={`text-[10px] font-extrabold px-1.5 sm:px-2 py-0.5 rounded-full border inline-flex items-center gap-1 whitespace-nowrap ${
                    dbConnected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      liveStatus.connected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                  {dbConnected ? 'DB' : '로컬'}
                </span>
              </div>
              <div className="hidden sm:block text-[11px] font-semibold text-slate-500">
                동호회 전용 자체 부수 · 출석 체크 · 부수 균등 조편성 · 상위부/하위부 분할 본선
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] sm:text-xs font-black inline-flex items-center gap-1 shadow-2xs transition"
              title="실시간 관전 QR 코드 및 카카오톡 링크 복사"
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-600" />
              <span>관전 QR</span>
            </button>
            <button
              type="button"
              onClick={() => setMemberModalOpen(true)}
              className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] sm:text-xs font-black inline-flex items-center gap-1 shadow-2xs transition"
              title="회원 추가·삭제 및 자체 부수(1~7부·선수부·희망부) 관리"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="sm:hidden">회원·부수</span>
              <span className="hidden sm:inline">회원·부수 관리</span>
            </button>
            {isOfficer ? (
              <button
                onClick={logoutOfficer}
                className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] sm:text-xs font-black inline-flex items-center gap-1 shadow-sm"
              >
                <Unlock className="w-3.5 h-3.5" /> {officerRole}
                <span className="hidden sm:inline"> 모드</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  setPinInput('');
                  setPinError('');
                  setPinModalOpen(true);
                }}
                className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1"
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="sm:hidden">임원 인증</span>
                <span className="hidden sm:inline">관전 전용 (임원 인증)</span>
              </button>
            )}
            <button
              onClick={() => setDashboardOpen(true)}
              className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] sm:text-xs font-black inline-flex items-center gap-1"
            >
              <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
              <span className="sm:hidden">통계</span>
              <span className="hidden sm:inline">통계·대시보드</span>
            </button>
            <button
              onClick={() => setPrintOpen(true)}
              className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs font-black inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" /> 인쇄
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-2.5 sm:px-4 pt-3 sm:pt-4 space-y-3 sm:space-y-4">
        {/* 5대 탭: [출석·조편성] [예선] [상/하위부 본선] [기록실] [동호회 대시보드] */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 bg-slate-200/80 p-1.5 rounded-2xl">
          <button
            onClick={() => setMainTab('setup')}
            className={`py-2.5 rounded-xl text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
              mainTab === 'setup' ? 'bg-white text-indigo-700 shadow' : 'text-slate-600'
            }`}
          >
            <Users className="w-4 h-4" /> 출석 · 조편성 ({selectedCount})
          </button>
          <button
            onClick={() => setMainTab('group')}
            className={`py-2.5 rounded-xl text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
              mainTab === 'group' ? 'bg-white text-blue-700 shadow' : 'text-slate-600'
            }`}
          >
            <ClipboardList className="w-4 h-4" /> 예선 ({completedGroupsCount}/{groups.length}조)
          </button>
          <button
            onClick={() => {
              if (!validateReadyForBrackets()) return;
              setMainTab('bracket');
            }}
            className={`py-2.5 rounded-xl text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
              mainTab === 'bracket' ? 'bg-white text-amber-700 shadow' : 'text-slate-600'
            }`}
          >
            <Trophy className="w-4 h-4" /> 상·하위부 본선
          </button>
          <button
            onClick={() => setMainTab('history')}
            className={`py-2.5 rounded-xl text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
              mainTab === 'history' ? 'bg-white text-emerald-700 shadow' : 'text-slate-600'
            }`}
          >
            <BookOpen className="w-4 h-4" /> 기록실
          </button>
          <button
            onClick={() => setMainTab('dashboard')}
            className={`col-span-2 sm:col-span-1 py-2.5 rounded-xl text-xs md:text-sm font-black inline-flex items-center justify-center gap-1.5 transition ${
              mainTab === 'dashboard' ? 'bg-white text-rose-700 shadow' : 'text-slate-600'
            }`}
          >
            <BarChart3 className="w-4 h-4" /> 동호회 대시보드
          </button>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: 동호회 회원(자체 부수) · 출석 체크 · 부수 균등 자동 조편성 */}
        {/* ================================================================= */}
        {mainTab === 'setup' && (
          <div className="space-y-4">
            {/* 리그 정보 & 조편성 컨트롤 */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-black text-slate-500 mb-1">리그명</label>
                  <input
                    value={leagueTitle}
                    onChange={(e) => setLeagueTitle(e.target.value)}
                    disabled={!isOfficer}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-black disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black text-slate-500 mb-1">경기 일자</label>
                  <input
                    type="date"
                    value={matchDate}
                    onChange={(e) => setMatchDate(e.target.value)}
                    disabled={!isOfficer}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-black disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black text-slate-500 mb-1">
                    예선 조 개수 (출석 {selectedCount}명 → 조당 약{' '}
                    {groupCount ? (selectedCount / groupCount).toFixed(1) : 0}명)
                  </label>
                  <div className="flex gap-1">
                    {[2, 3, 4, 5, 6, 8].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setGroupCount(n)}
                        className={`flex-1 h-10 rounded-xl text-xs font-black border transition ${
                          groupCount === n
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {n}조
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(new Set(members.filter((m) => m.active).map((m) => m.id)))
                    }
                    className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                  >
                    활동회원 전체 선택
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-500"
                  >
                    선택 해제
                  </button>
                  <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 ml-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showInactive}
                      onChange={(e) => setShowInactive(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    휴면회원 표시
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => runClubAutoDraw('balanced')}
                    className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs md:text-sm font-black inline-flex items-center gap-1.5 shadow"
                  >
                    <Shuffle className="w-4 h-4" /> 🎴 부수 균등 편성 ({selectedCount}명)
                  </button>
                  <button
                    type="button"
                    onClick={() => runClubAutoDraw('monthly')}
                    className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs md:text-sm font-black inline-flex items-center gap-1.5 shadow"
                    title="비슷한 실력(부수)끼리 1조(최상위)~N조(하위)로 묶는 월례대회 편성"
                  >
                    <CalendarRange className="w-4 h-4" /> 🗓️ 월례대회 (부수별)
                  </button>
                  <button
                    type="button"
                    onClick={() => runClubAutoDraw('random')}
                    className="h-10 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black inline-flex items-center gap-1.5"
                  >
                    <Dices className="w-4 h-4" /> 🎴 완전 랜덤
                  </button>
                </div>
              </div>
            </div>

            {/* 새 회원 추가 (임원 전용) */}
            {isOfficer && (
              <form
                onSubmit={handleAddMember}
                className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center gap-2"
              >
                <span className="text-xs font-black text-slate-700 inline-flex items-center gap-1">
                  <Plus className="w-4 h-4 text-indigo-600" /> 동호회 신규 회원 추가:
                </span>
                <input
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="회원 이름"
                  className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-bold w-36 outline-none focus:border-indigo-600"
                />
                <select
                  value={newMemberGrade}
                  onChange={(e) => setNewMemberGrade(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                >
                  {CLUB_GRADE_OPTIONS.map((g) => (
                    <option key={g.label} value={g.label}>
                      자체 {g.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                >
                  추가
                </button>
              </form>
            )}

            {/* 출석 체크 그리드 (부수 읽기 전용 · 가나다순/부수순 정렬 · 활동 글자 제거) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs font-black text-slate-700 mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    <UserCheck className="w-4 h-4 inline text-indigo-600 mr-1" />
                    오늘 출석 회원 체크 (클릭하여 선택)
                  </span>
                  <div className="inline-flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setMemberSort('name')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-black transition ${
                        memberSort === 'name'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      가나다순
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberSort('grade')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-black transition ${
                        memberSort === 'grade'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      부수순
                    </button>
                  </div>
                </div>
                <span className="text-indigo-600">{selectedCount}명 선택됨</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {visibleMembers.map((m) => {
                  const checked = selectedIds.has(m.id);
                  return (
                    <div
                      key={m.id}
                      onClick={() => toggleAttendee(m.id)}
                      className={`p-2 rounded-xl border cursor-pointer transition flex items-center justify-between gap-1.5 ${
                        checked
                          ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-200'
                          : m.active
                          ? 'bg-white border-slate-200 hover:border-slate-300'
                          : 'bg-slate-50 border-dashed border-slate-200 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                            checked
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="text-xs font-black text-slate-900 truncate">{m.name}</span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!m.active && (
                          <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-slate-200 text-slate-500">
                            휴면
                          </span>
                        )}
                        <span className="text-[11px] font-extrabold text-blue-600 px-1.5 py-0.5 rounded-md bg-blue-50/80">
                          {m.grade}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: 예선 조별리그 (기본: 5인+ 최적 N×N 풀리그 테이블 + 상·하위부/월례대회 버튼!) */}
        {/* ================================================================= */}
        {mainTab === 'group' && (
          <div className="space-y-3">
            {/* 상단 액션 바: 상·하위부 본선 시작 + 월례대회 + 예선 채우기 + 뷰 전환 */}
            <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!validateReadyForBrackets()) return;
                    setShowInlineBrackets(true);
                    setTimeout(() => {
                      document
                        .getElementById('club-inline-brackets')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 80);
                  }}
                  className={`h-9 px-3.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition ${
                    allGroupsReadyForBrackets
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : 'bg-slate-200 hover:bg-slate-300 text-slate-600'
                  }`}
                >
                  <Trophy className="w-4 h-4" /> 상·하위부 본선 시작 ↓
                </button>
                <button
                  type="button"
                  onClick={() => runClubAutoDraw('monthly')}
                  className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition"
                  title="비슷한 부수끼리 묶는 월례대회 리그 자동 편성"
                >
                  <CalendarRange className="w-4 h-4" /> 🗓️ 월례대회 (부수별)
                </button>
                {isOfficer && (
                  <>
                    <button
                      onClick={simulateClubGroups}
                      className="h-9 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-black inline-flex items-center gap-1"
                    >
                      <Zap className="w-3.5 h-3.5" /> 예선 자동 채우기
                    </button>
                    <button
                      onClick={resetAllScores}
                      className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-slate-600 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 초기화
                    </button>
                  </>
                )}
              </div>

              <div className="inline-flex bg-slate-100 border border-slate-200 rounded-xl p-0.5 gap-0.5">
                <button
                  onClick={() => setGroupViewMode('matrix')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 ${
                    groupViewMode === 'matrix'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" /> 테이블
                </button>
                <button
                  onClick={() => setGroupViewMode('compact')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 ${
                    groupViewMode === 'compact'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5" /> 한줄
                </button>
                <button
                  onClick={() => setGroupViewMode('cards')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 ${
                    groupViewMode === 'cards'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" /> 카드
                </button>
              </div>
            </div>

            {groups.length === 0 ? (
              <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center space-y-3">
                <div className="text-3xl">🏓</div>
                <div className="text-base font-black text-slate-900">
                  {clubName}의 첫 리그전을 시작해 보세요!
                </div>
                <p className="text-xs font-semibold text-slate-500 leading-relaxed">
                  {members.length === 0
                    ? '아직 등록된 회원이 없습니다. 임원 인증 후 상단 [회원·부수 관리] 또는 [출석·조편성]에서 우리 동호회 회원을 먼저 등록해 주세요.'
                    : `등록된 회원 ${members.length}명이 있습니다. [출석·조편성] 탭에서 오늘 출석 회원을 체크하고 조편성을 진행해 주세요.`}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMemberModalOpen(true)}
                    className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black"
                  >
                    👥 회원·부수 등록하기
                  </button>
                  <button
                    type="button"
                    onClick={() => setMainTab('setup')}
                    className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-black"
                  >
                    출석 · 조편성으로 이동 →
                  </button>
                </div>
              </div>
            ) : groupViewMode === 'matrix' ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                {groups.map((group) => (
                  <ClubRoundRobinMatrix
                    key={group.groupNo}
                    group={group}
                    scores={groupScores}
                    manualRanks={manualRanksByGroup[group.groupNo]}
                    canEditRoster={isOfficer}
                    isEditingRoster={editingGroupNos.has(group.groupNo)}
                    onToggleEditRoster={toggleEditGroupRoster}
                    onBlockedScoreClick={(gNo) =>
                      flash(`🔒 ${gNo}조 조편성 수정 중입니다. 먼저 [✅ 조편성 완료] 버튼을 눌러주세요!`)
                    }
                    onOpenScoreModal={requestScore}
                    onOpenTieBreak={setTieBreakModal}
                    onClickPlayer={(fromGroupNo, entry) =>
                      setMovePlayerModal({ fromGroupNo, entry })
                    }
                    onAddPlayerToGroup={(gNo) => setAddPlayerGroupNo(gNo)}
                  />
                ))}
              </div>
            ) : groupViewMode === 'compact' ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-200 overflow-hidden">
                {groups.map((group) => (
                  <GroupLeagueCompactRow
                    key={group.groupNo}
                    group={group}
                    eventType="singles"
                    scores={groupScores}
                    qualifyTopN={Math.round(group.entries.length / 2)}
                    manualRanks={manualRanksByGroup[group.groupNo]}
                    isExpanded={Boolean(expandedGroups[group.groupNo])}
                    onToggleExpand={() =>
                      setExpandedGroups((prev) => ({
                        ...prev,
                        [group.groupNo]: !prev[group.groupNo],
                      }))
                    }
                    onOpenScoreModal={requestScore}
                    onOpenTieBreak={setTieBreakModal}
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {groups.map((group) => (
                  <GroupLeagueCard
                    key={group.groupNo}
                    group={group}
                    eventType="singles"
                    scores={groupScores}
                    qualifyTopN={Math.round(group.entries.length / 2)}
                    manualRanks={manualRanksByGroup[group.groupNo]}
                    onOpenScoreModal={requestScore}
                    onOpenTieBreak={setTieBreakModal}
                  />
                ))}
              </div>
            )}

            {/* 상·하위부 본선 시작 버튼 클릭 시 예선 테이블 바로 아래에 대덕밸리 시그니처 2단 대칭 본선 표시! */}
            {(showInlineBrackets ||
              Object.keys(upperBracketScores).length > 0 ||
              Object.keys(lowerBracketScores).length > 0) && (
              <section
                id="club-inline-brackets"
                className="pt-5 border-t-2 border-dashed border-slate-300"
              >
                {renderClubSplitBracketsSection()}
              </section>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: 상위부 / 하위부 분할 본선 (좌 상위 → | ← 우 하위 2단 대칭!) */}
        {/* ================================================================= */}
        {mainTab === 'bracket' && renderClubSplitBracketsSection()}

        {/* ================================================================= */}
        {/* TAB 4: 역대 리그 기록실 (과거 43회차+ 날짜별 예선표·입상·본선 열람) */}
        {/* ================================================================= */}
        {mainTab === 'history' && (
          <ClubHistoryArchive clubSlug={clubSlug} clubName={clubName} />
        )}

        {/* ================================================================= */}
        {/* TAB 4: 우리 동호회 전용 누적 통계 대시보드 (레이더 · 랭킹 · H2H) */}
        {/* ================================================================= */}
        {mainTab === 'dashboard' && (
          <ClubAnalyticsDashboard
            clubSlug={clubSlug}
            clubName={clubName}
            currentBoardSlug={boardSlug}
            dataset={dataset}
            groupScores={groupScores}
            bracketScores={mergedBracketScores}
            members={members}
            isOfficer={isOfficer}
            onSettleCurrentToDb={async () => {
              const res = await finalizeBoardAnalyticsToDb({
                slug: boardSlug,
                dataset,
                groupScoresByDiv: { 'club-main': groupScores },
                bracketScoresByDiv: { 'club-main': mergedBracketScores },
                markFinished: true,
                tournamentType: 'club_league',
              });
              if (res.ok) {
                flash(
                  `✅ 오늘 리그 DB 누적 정산 완료! (입상 ${res.placementsCount} · 개인 ${res.playersCount}명 · ${res.matchesCount}경기)`
                );
              } else {
                flash(`⚠️ DB 정산 실패: ${res.error || '연결 확인 필요'}`);
              }
            }}
          />
        )}
      </main>

      {/* 예선 미완료 시 상·하위부 본선 시작 차단 안내 팝업 */}
      {bracketGuardModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setBracketGuardModal(null)}
        >
          <div
            className="bg-white rounded-2xl border-2 border-amber-300 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2">
              <div className="text-sm font-black text-amber-950 flex items-center gap-1.5">
                ⚠️ {bracketGuardModal.title}
              </div>
              <button
                type="button"
                onClick={() => setBracketGuardModal(null)}
                className="p-1 rounded-lg hover:bg-amber-100 text-amber-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs font-bold text-slate-600">
                모든 조의 예선 경기와 동률 순위 확정이 끝나야 상·하위부 본선 대진표를 생성할 수
                있습니다.
              </p>
              <ul className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-extrabold text-slate-800">
                {bracketGuardModal.items.map((msg, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="text-rose-500 shrink-0">•</span>
                    <span>{msg}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setBracketGuardModal(null)}
                className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 📱 실시간 관전 QR 코드 & 카카오톡 공유 링크 모달 */}
      <ClubShareQrModal
        open={qrModalOpen}
        clubName={clubName}
        shareUrl={typeof window !== 'undefined' ? window.location.href : ''}
        onClose={() => setQrModalOpen(false)}
      />

      {/* 🎴 고스톱(화투) 순차 조 뽑기 모달 */}
      <HwatuDrawModal
        session={hwatuSession}
        onComplete={(drawnGroups, modeLabel) => {
          setHwatuSession(null);
          void commitDrawnGroups(drawnGroups, modeLabel);
        }}
        onCancel={() => setHwatuSession(null)}
      />

      {/* 동호회별 독립 회원 명단 & 자체 부수 DB 관리 모달 */}
      <ClubMemberManagerModal
        open={memberModalOpen}
        clubSlug={clubSlug}
        clubName={clubName}
        members={members}
        rosterDbConnected={rosterDbConnected}
        isOfficer={isOfficer}
        onClose={() => setMemberModalOpen(false)}
        onAddMember={addMemberDirect}
        onUpdateGrade={updateMemberGrade}
        onToggleActive={toggleMemberActive}
        onDeleteMember={deleteMemberById}
      />

      {/* 공용 점수 입력 모달 (1경기 삭제 & 결승 공동우승 지원) */}
      <ScoreInputModal
        modal={scoreModal}
        hasExistingScore={Boolean(
          scoreModal &&
            (scoreModal.kind === 'group'
              ? groupScores[scoreModal.key]
              : scoreModal.key.startsWith('L-')
              ? lowerBracketScores[scoreModal.key]
              : upperBracketScores[scoreModal.key])
        )}
        onClose={() => setScoreModal(null)}
        onApply={applyScore}
        onDeleteScore={deleteCurrentScore}
      />

      {/* 공용 동률 판정 근거 & 완전 동률 수동 순위 확정 모달 */}
      <TieBreakModal
        target={tieBreakModal}
        canEditManualRank={isOfficer}
        onSelectManualRank={handleSelectManualRank}
        onClose={() => setTieBreakModal(null)}
      />

      {/* 리그전표 수정 모달 ①: 선수 조 이동 / 대기 명단으로 빼기 (index.html openMoveGroupPortal 계승) */}
      {movePlayerModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setMovePlayerModal(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="text-sm font-black truncate">
                🔀 조 이동 · {movePlayerModal.entry.name} ({movePlayerModal.entry.grade})
              </div>
              <button
                type="button"
                onClick={() => setMovePlayerModal(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <p className="text-[11px] font-bold text-slate-500">
                현재 <b>{movePlayerModal.fromGroupNo}조</b> 소속입니다. 이동 시 이 선수의 기존 경기
                기록만 정리되며, 나머지 선수들의 점수는 그대로 보존됩니다.
              </p>

              <div className="grid grid-cols-3 gap-2">
                {groups.map((g) => {
                  const isCurrent = g.groupNo === movePlayerModal.fromGroupNo;
                  return (
                    <button
                      key={`mv-${g.groupNo}`}
                      type="button"
                      disabled={isCurrent}
                      onClick={() =>
                        void handleMovePlayer(
                          movePlayerModal.entry,
                          movePlayerModal.fromGroupNo,
                          g.groupNo
                        )
                      }
                      className={`h-10 rounded-xl text-xs font-black border transition ${
                        isCurrent
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : 'bg-white text-slate-900 border-indigo-200 hover:bg-indigo-600 hover:text-white hover:border-indigo-600'
                      }`}
                    >
                      {g.groupNo}조 {isCurrent ? '(현재)' : `(${g.entries.length}명)`}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `'${movePlayerModal.entry.name}' 선수의 기존 경기 기록을 삭제하고 대기 명단으로 이동할까요?`
                    )
                  ) {
                    void handleMovePlayer(
                      movePlayerModal.entry,
                      movePlayerModal.fromGroupNo,
                      null
                    );
                  }
                }}
                className="w-full h-10 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-black transition"
              >
                대기 명단으로 빼기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 리그전표 수정 모달 ②: 조에 대기 회원 / 당일 게스트 추가 */}
      {addPlayerGroupNo !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setAddPlayerGroupNo(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="text-sm font-black">
                ➕ {addPlayerGroupNo}조 선수 추가
              </div>
              <button
                type="button"
                onClick={() => setAddPlayerGroupNo(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <div>
                <div className="text-xs font-black text-slate-700 mb-2">
                  대기 명단 회원 ({unassignedMembers.length}명 · 클릭 시 즉시 {addPlayerGroupNo}조 합류)
                </div>
                {unassignedMembers.length === 0 ? (
                  <div className="text-xs font-bold text-slate-400 bg-slate-50 rounded-xl p-3 text-center">
                    현재 대기 중인 등록 회원이 없습니다. 아래에서 신규/게스트를 바로 추가할 수 있습니다.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-1">
                    {unassignedMembers.map((m) => (
                      <button
                        key={`add-${m.id}`}
                        type="button"
                        onClick={() => void handleAddMemberToGroup(addPlayerGroupNo, m)}
                        className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-400 text-left flex items-center justify-between gap-1 transition"
                      >
                        <span className="text-xs font-black text-slate-900 truncate">{m.name}</span>
                        <span className="text-[10px] font-extrabold text-blue-600 shrink-0">
                          {m.grade}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleAddQuickGuestToGroup}
                className="pt-3 border-t border-slate-200 space-y-2"
              >
                <div className="text-xs font-black text-slate-700">
                  당일 신규 / 게스트 바로 추가
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    value={quickGuestName}
                    onChange={(e) => setQuickGuestName(e.target.value)}
                    placeholder="이름 입력"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-300 text-xs font-bold outline-none focus:border-indigo-600"
                  />
                  <select
                    value={quickGuestGrade}
                    onChange={(e) => setQuickGuestGrade(e.target.value)}
                    className="h-9 px-2 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                  >
                    {CLUB_GRADE_OPTIONS.map((g) => (
                      <option key={g.label} value={g.label}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shrink-0"
                  >
                    추가
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 공용 4탭 통계 대시보드 (입상·개인전적·상대전적·엑셀·DB 마감정산) */}
      <TournamentDashboardModal
        open={dashboardOpen}
        onClose={() => setDashboardOpen(false)}
        dataset={dataset}
        groupScoresByDiv={{ 'club-main': groupScores }}
        bracketScoresByDiv={{ 'club-main': mergedBracketScores }}
        boardSlug={boardSlug}
        isHost={isOfficer}
        dbConnected={dbConnected}
      />

      {/* 공용 오프라인 하드카피 인쇄 센터 */}
      <PrintCenterModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        dataset={dataset}
        currentDiv={dataset.divisions[0]}
        groupScoresByDiv={{ 'club-main': groupScores }}
        bracketScoresByDiv={{ 'club-main': mergedBracketScores }}
        onRestoreBackup={(gScores, bScores) => {
          setGroupScores(gScores['club-main'] || {});
          const bMap = bScores['club-main'] || {};
          const uMap: Record<string, GroupMatchScore> = {};
          const lMap: Record<string, GroupMatchScore> = {};
          for (const [k, v] of Object.entries(bMap)) {
            if (k.startsWith('L-')) lMap[k] = v;
            else uMap[k] = v;
          }
          setUpperBracketScores(uMap);
          setLowerBracketScores(lMap);
        }}
      />

      {/* 동호회 임원(회장·부회장·경기이사) PIN 인증 모달 */}
      {pinModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setPinModalOpen(false)}
        >
          <form
            onSubmit={handlePinSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-5 w-full max-w-xs shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-amber-500" /> 동호회 임원진 인증
              </span>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-semibold text-slate-500">
              {clubName} <b>회장 · 부회장 · 경기이사</b>만 회원/조편성/점수를 수정할 수 있습니다.
              {clubSlug === 'daedeok-valley' && (
                <> (기본 PIN: <b>1111</b>)</>
              )}
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {(['회장', '부회장', '경기이사'] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setPinRolePick(role)}
                  className={`py-2 rounded-xl text-xs font-black border transition ${
                    pinRolePick === role
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError('');
              }}
              placeholder="임원 PIN 4자리 (1111)"
              className="w-full h-11 px-3 rounded-xl border-2 border-slate-300 focus:border-indigo-600 text-center text-lg font-black tracking-widest outline-none"
            />
            {pinError && <div className="text-xs font-bold text-rose-600">{pinError}</div>}
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black transition"
            >
              {pinRolePick} 모드로 시작하기
            </button>
          </form>
        </div>
      )}

      {/* 하단 플로팅 알림 */}
      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900/95 text-white text-xs sm:text-sm font-black shadow-2xl border border-slate-700 whitespace-nowrap max-w-[92vw] truncate">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
