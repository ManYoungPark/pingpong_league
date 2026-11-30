import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  Trophy,
  ClipboardList,
  Zap,
  RotateCcw,
  Tv,
  ShieldCheck,
  X,
  Upload,
  GitBranch,
  LayoutGrid,
  List,
  Dices,
  BarChart3,
  Lock,
  Unlock,
  Printer,
  PlusCircle,
  Camera,
  Database,
} from 'lucide-react';
import rawDataset from '../../core/daejeon8thData.json';
import { CUSTOM_DATASET_STORAGE_KEY } from '../../core/engine/autoDraw';
import {
  checkLiveBoardsDb,
  clearBoardScoresInDb,
  deleteSingleMatchScoreFromDb,
  generateBoardSlug,
  loadBoardBySlug,
  loadBoardScoresOnly,
  saveBoardToDb,
  upsertBulkScoresToDb,
  upsertMatchScoreToDb,
} from '../../core/boardRepository';
import { parseTournamentExcel } from '../../core/excelParser';
import {
  connectLiveRoom,
  loadLocalScores,
  saveLocalScores,
  type LiveRoomHandle,
  type LiveSyncStatus,
} from '../../core/liveSync';
import {
  buildMainBracket,
  computeGroupStandings,
  simulateRandomBracketScores,
  simulateRandomGroupScores,
  type DaejeonTournamentDataset,
  type GroupMatchScore,
  type RawDivision,
  type RawEntry,
} from '../../core/tournamentEngine';
import { BracketRoundCards } from '../../components/tournament/BracketRoundCards';
import { GroupLeagueCard, GroupLeagueCompactRow } from '../../components/tournament/GroupLeagueCard';
import { ScoreInputModal, type ScoreModalTarget } from '../../components/tournament/ScoreInputModal';
import { TieBreakModal, type TieBreakModalTarget } from '../../components/tournament/TieBreakModal';
import { TournamentDashboardModal } from '../../components/tournament/TournamentDashboardModal';
import { PrintCenterModal } from '../../components/tournament/PrintCenterModal';
import { AiScoresheetModal } from '../../components/tournament/AiScoresheetModal';
import { SavedBoardsModal } from '../../components/tournament/SavedBoardsModal';
import { BracketTreeView } from './BracketTreeView';

const DEFAULT_DATASET = rawDataset as DaejeonTournamentDataset;
const HOST_PIN = '1111';
const HOST_PIN_STORAGE_KEY = 'pingpong_v2_host_pin';

interface SearchHit {
  divisionId: string;
  divisionTitle: string;
  eventType: 'singles' | 'team';
  groupNo: number;
  entry: RawEntry;
}

export function TournamentBoard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCustom = useMemo<DaejeonTournamentDataset | null>(() => {
    if (searchParams.get('source') !== 'custom') return null;
    try {
      const raw = localStorage.getItem(CUSTOM_DATASET_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DaejeonTournamentDataset;
      return parsed?.divisions?.length ? parsed : null;
    } catch {
      return null;
    }
  }, [searchParams]);

  const [dataset, setDataset] = useState<DaejeonTournamentDataset>(initialCustom || DEFAULT_DATASET);
  const [isUploadedData, setIsUploadedData] = useState<boolean>(Boolean(initialCustom));
  const [uploadNotice, setUploadNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 기본 선택: 개인단식 남자 3~4부 (48명 · 16조 — 대덕밸리클럽 박만영·박병재 포함!)
  const defaultDiv =
    dataset.divisions.find((d) => d.title.includes('남자 3~4부')) || dataset.divisions[0];

  const [catFilter, setCatFilter] = useState<'singles_m' | 'singles_f' | 'team'>('singles_m');
  const [selectedDivId, setSelectedDivId] = useState<string>(defaultDiv.id);
  const [stageTab, setStageTab] = useState<'group' | 'bracket'>('group');
  const [groupViewMode, setGroupViewMode] = useState<'compact' | 'cards'>('compact');
  const [expandedGroups, setExpandedGroups] = useState<Record<number, boolean>>({});
  const [bracketViewMode, setBracketViewMode] = useState<'cards' | 'tree'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'tree' : 'cards'
  );
  const [selectedRoundIdx, setSelectedRoundIdx] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [highlightedGroupNo, setHighlightedGroupNo] = useState<number | null>(null);

  // 역할 분리: 일반 접속 기본값 = 👀 관전 전용 (500명 오터치/장난 차단), PIN(1111) 인증 시 ✏️ 진행자 모드
  const [isHost, setIsHost] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'host' && params.get('pin') === HOST_PIN) {
      try {
        localStorage.setItem(HOST_PIN_STORAGE_KEY, HOST_PIN);
      } catch {
        // ignore
      }
      return true;
    }
    if (params.get('mode') === 'viewer') return false;
    try {
      return localStorage.getItem(HOST_PIN_STORAGE_KEY) === HOST_PIN;
    } catch {
      return false;
    }
  });
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [dashboardOpen, setDashboardOpen] = useState<boolean>(false);
  const [printOpen, setPrintOpen] = useState<boolean>(false);
  const [aiScanOpen, setAiScanOpen] = useState<boolean>(false);
  const [savedBoardsOpen, setSavedBoardsOpen] = useState<boolean>(false);
  const [dbConnected, setDbConnected] = useState<boolean>(false);
  const boardEnsuredRef = useRef<Set<string>>(new Set());

  const urlBoardSlug = searchParams.get('t');

  // 실시간 동기화 방 ID & DB 슬러그 (?t=slug 우선, 기본 대전협회장배는 고정 ID)
  const roomId = useMemo(() => {
    if (urlBoardSlug) return urlBoardSlug;
    if (!isUploadedData) return 'daejeon_8th_live';
    return `excel_${dataset.tournamentTitle.replace(/[^a-zA-Z0-9가-힣]/g, '').slice(0, 24) || 'custom'}`;
  }, [urlBoardSlug, isUploadedData, dataset.tournamentTitle]);

  // 부문별 예선 스코어 & 본선 스코어 저장 (localStorage 복구 + Supabase Realtime 실시간 전 기기 동기화!)
  const [groupScoresByDiv, setGroupScoresByDiv] = useState<
    Record<string, Record<string, GroupMatchScore>>
  >(() => loadLocalScores('daejeon_8th_live')?.groupScoresByDiv || {});
  const [bracketScoresByDiv, setBracketScoresByDiv] = useState<
    Record<string, Record<string, GroupMatchScore>>
  >(() => loadLocalScores('daejeon_8th_live')?.bracketScoresByDiv || {});

  const [liveStatus, setLiveStatus] = useState<LiveSyncStatus>({
    connected: false,
    hostCount: 0,
    lastSyncedAt: null,
  });
  const [syncFlashMsg, setSyncFlashMsg] = useState<string | null>(null);

  const liveRoomRef = useRef<LiveRoomHandle | null>(null);
  const latestScoresRef = useRef({
    groupScoresByDiv,
    bracketScoresByDiv,
    updatedAt: loadLocalScores(roomId)?.updatedAt || 0,
  });
  latestScoresRef.current.groupScoresByDiv = groupScoresByDiv;
  latestScoresRef.current.bracketScoresByDiv = bracketScoresByDiv;

  useEffect(() => {
    const saved = loadLocalScores(roomId);
    if (saved) {
      setGroupScoresByDiv(saved.groupScoresByDiv);
      setBracketScoresByDiv(saved.bracketScoresByDiv);
      latestScoresRef.current = {
        groupScoresByDiv: saved.groupScoresByDiv,
        bracketScoresByDiv: saved.bracketScoresByDiv,
        updatedAt: saved.updatedAt,
      };
    }

    const handle = connectLiveRoom(
      roomId,
      isHost,
      () => ({
        groupScoresByDiv: latestScoresRef.current.groupScoresByDiv,
        bracketScoresByDiv: latestScoresRef.current.bracketScoresByDiv,
        updatedAt: latestScoresRef.current.updatedAt,
        senderId: '',
      }),
      (remote) => {
        latestScoresRef.current = {
          groupScoresByDiv: remote.groupScoresByDiv,
          bracketScoresByDiv: remote.bracketScoresByDiv,
          updatedAt: remote.updatedAt,
        };
        setGroupScoresByDiv(remote.groupScoresByDiv);
        setBracketScoresByDiv(remote.bracketScoresByDiv);
        setSyncFlashMsg('🔄 본부석에서 전체 점수가 실시간 반영되었습니다');
        setTimeout(() => setSyncFlashMsg(null), 2400);
      },
      (delta) => {
        // 1경기 델타 병합 -> 다중 코트 동시 입력 충돌(Lost Update) 0%!
        const curG = latestScoresRef.current.groupScoresByDiv;
        const curB = latestScoresRef.current.bracketScoresByDiv;
        const nextG =
          delta.kind === 'group'
            ? {
                ...curG,
                [delta.divId]: { ...(curG[delta.divId] || {}), [delta.matchKey]: delta.score },
              }
            : curG;
        const nextB =
          delta.kind === 'bracket'
            ? {
                ...curB,
                [delta.divId]: { ...(curB[delta.divId] || {}), [delta.matchKey]: delta.score },
              }
            : curB;
        latestScoresRef.current = {
          groupScoresByDiv: nextG,
          bracketScoresByDiv: nextB,
          updatedAt: delta.updatedAt,
        };
        saveLocalScores(roomId, nextG, nextB, delta.updatedAt);
        setGroupScoresByDiv(nextG);
        setBracketScoresByDiv(nextB);
        setSyncFlashMsg(`🔄 실시간 점수 반영 (${delta.score.s1} : ${delta.score.s2})`);
        setTimeout(() => setSyncFlashMsg(null), 2000);
      },
      (status) => setLiveStatus(status)
    );
    liveRoomRef.current = handle;

    return () => {
      handle.disconnect();
      liveRoomRef.current = null;
    };
  }, [roomId, isHost]);

  // Supabase pingpong_v2 DB 연결 확인 및 ?t=slug 대회/스코어 자동 로드
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const health = await checkLiveBoardsDb();
      if (cancelled) return;
      setDbConnected(health.connected);
      if (!health.connected) return;

      if (urlBoardSlug) {
        const res = await loadBoardBySlug(urlBoardSlug);
        if (cancelled) return;
        if (res.ok && res.data) {
          const loaded = res.data;
          boardEnsuredRef.current.add(urlBoardSlug);
          setDataset(loaded.dataset);
          setIsUploadedData(urlBoardSlug !== 'daejeon_8th_live');
          const firstDiv = loaded.dataset.divisions[0];
          if (firstDiv) {
            if (firstDiv.eventType === 'team') setCatFilter('team');
            else if (firstDiv.gender === '여') setCatFilter('singles_f');
            else setCatFilter('singles_m');
            setSelectedDivId(firstDiv.id);
          }
          latestScoresRef.current = {
            groupScoresByDiv: loaded.groupScoresByDiv,
            bracketScoresByDiv: loaded.bracketScoresByDiv,
            updatedAt: Date.now(),
          };
          setGroupScoresByDiv(loaded.groupScoresByDiv);
          setBracketScoresByDiv(loaded.bracketScoresByDiv);
          saveLocalScores(urlBoardSlug, loaded.groupScoresByDiv, loaded.bracketScoresByDiv);
          setSyncFlashMsg(`☁️ DB에서 "${loaded.summary.title}" 대회를 불러왔습니다`);
          setTimeout(() => setSyncFlashMsg(null), 2600);
        } else if (res.error) {
          setUploadNotice({ type: 'err', msg: `DB 로드 실패: ${res.error}` });
        }
      } else if (!isUploadedData) {
        const scoresRes = await loadBoardScoresOnly('daejeon_8th_live');
        if (cancelled || !scoresRes.ok) return;
        const hasAny =
          Object.keys(scoresRes.groupScoresByDiv).length > 0 ||
          Object.keys(scoresRes.bracketScoresByDiv).length > 0;
        if (hasAny) {
          boardEnsuredRef.current.add('daejeon_8th_live');
          latestScoresRef.current = {
            groupScoresByDiv: scoresRes.groupScoresByDiv,
            bracketScoresByDiv: scoresRes.bracketScoresByDiv,
            updatedAt: Date.now(),
          };
          setGroupScoresByDiv(scoresRes.groupScoresByDiv);
          setBracketScoresByDiv(scoresRes.bracketScoresByDiv);
          saveLocalScores(
            'daejeon_8th_live',
            scoresRes.groupScoresByDiv,
            scoresRes.bracketScoresByDiv
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [urlBoardSlug, isUploadedData]);

  const ensureBoardSavedInDb = async (slug: string, ds: DaejeonTournamentDataset): Promise<boolean> => {
    if (!dbConnected) return false;
    if (boardEnsuredRef.current.has(slug)) return true;
    const saved = await saveBoardToDb({ slug, dataset: ds });
    if (saved.ok) {
      boardEnsuredRef.current.add(slug);
      return true;
    }
    return false;
  };

  const commitFullScores = (
    nextGroup: Record<string, Record<string, GroupMatchScore>>,
    nextBracket: Record<string, Record<string, GroupMatchScore>>
  ) => {
    latestScoresRef.current = {
      groupScoresByDiv: nextGroup,
      bracketScoresByDiv: nextBracket,
      updatedAt: Date.now(),
    };
    setGroupScoresByDiv(nextGroup);
    setBracketScoresByDiv(nextBracket);
    liveRoomRef.current?.broadcastFullScores(nextGroup, nextBracket);
    if (dbConnected) {
      void ensureBoardSavedInDb(roomId, dataset).then((ok) => {
        if (ok) void upsertBulkScoresToDb(roomId, nextGroup, nextBracket);
      });
    }
  };

  const pendingScoreTargetRef = useRef<ScoreModalTarget | null>(null);

  const requestScoreModal = (target: ScoreModalTarget) => {
    if (!isHost) {
      pendingScoreTargetRef.current = target;
      setPinInput('');
      setPinError('');
      setPinModalOpen(true);
      setSyncFlashMsg('🔒 진행자 PIN(1111) 인증 후 바로 점수를 입력할 수 있습니다.');
      setTimeout(() => setSyncFlashMsg(null), 2800);
      return;
    }
    setScoreModal(target);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === HOST_PIN) {
      setIsHost(true);
      try {
        localStorage.setItem(HOST_PIN_STORAGE_KEY, HOST_PIN);
      } catch {
        // ignore
      }
      setPinModalOpen(false);
      setPinInput('');
      setPinError('');
      if (pendingScoreTargetRef.current) {
        setScoreModal(pendingScoreTargetRef.current);
        pendingScoreTargetRef.current = null;
      }
    } else {
      setPinError('PIN 번호가 일치하지 않습니다. (기본 테스트 PIN: 1111)');
    }
  };

  const switchToViewerMode = () => {
    setIsHost(false);
    try {
      localStorage.removeItem(HOST_PIN_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  // 스코어 입력 모달 상태
  const [scoreModal, setScoreModal] = useState<ScoreModalTarget | null>(null);
  const [tieBreakModal, setTieBreakModal] = useState<TieBreakModalTarget | null>(null);
  // 종목별 예선 완전 동률 수동 순위 확정 (divId -> groupNo -> entryId -> rank)
  const [manualRanksByDiv, setManualRanksByDiv] = useState<
    Record<string, Record<number, Record<string, number>>>
  >({});

  const stats = useMemo(() => {
    let singlesPlayers = 0;
    let teamsCount = 0;
    let mCount = 0;
    let fCount = 0;
    let tCount = 0;
    for (const d of dataset.divisions) {
      const n = d.groups.reduce((acc, g) => acc + g.entries.length, 0);
      if (d.eventType === 'team') {
        teamsCount += n;
        tCount++;
      } else {
        singlesPlayers += n;
        if (d.gender === '여') fCount++;
        else mCount++;
      }
    }
    return { singlesPlayers, teamsCount, mCount, fCount, tCount };
  }, [dataset]);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = await parseTournamentExcel(buf, file.name);
      setDataset(parsed);
      setIsUploadedData(true);
      setGroupScoresByDiv({});
      setBracketScoresByDiv({});
      setHighlightedGroupNo(null);
      setSelectedRoundIdx(0);
      setStageTab('group');

      const firstDiv = parsed.divisions[0];
      if (firstDiv) {
        if (firstDiv.eventType === 'team') setCatFilter('team');
        else if (firstDiv.gender === '여') setCatFilter('singles_f');
        else setCatFilter('singles_m');
        setSelectedDivId(firstDiv.id);
      }

      const totalEntries = parsed.divisions.reduce(
        (s, d) => s + d.groups.reduce((gs, g) => gs + g.entries.length, 0),
        0
      );

      let savedSuffix = '';
      if (dbConnected) {
        const slug = generateBoardSlug('xl');
        const saved = await saveBoardToDb({ slug, dataset: parsed });
        if (saved.ok) {
          boardEnsuredRef.current.add(slug);
          setSearchParams({ t: slug });
          savedSuffix = ` · ☁️ DB 저장됨 (?t=${slug})`;
        }
      }

      setUploadNotice({
        type: 'ok',
        msg: `"${file.name}" 불러오기 완료 (${parsed.divisions.length}개 종목 · ${totalEntries.toLocaleString()}명/팀)${savedSuffix}`,
      });
    } catch (err) {
      setUploadNotice({
        type: 'err',
        msg: err instanceof Error ? err.message : '엑셀 파일 파싱 중 오류가 발생했습니다.',
      });
    }
  };

  const restoreDefaultDataset = () => {
    setDataset(DEFAULT_DATASET);
    setIsUploadedData(false);
    setUploadNotice(null);
    if (searchParams.get('source') || searchParams.get('t')) {
      setSearchParams({});
    }
    setGroupScoresByDiv({});
    setBracketScoresByDiv({});
    setHighlightedGroupNo(null);
    setSelectedRoundIdx(0);
    setStageTab('group');
    setCatFilter('singles_m');
    const def =
      DEFAULT_DATASET.divisions.find((d) => d.title.includes('남자 3~4부')) ||
      DEFAULT_DATASET.divisions[0];
    setSelectedDivId(def.id);
  };

  const divisionsInCat = useMemo(() => {
    return dataset.divisions.filter((d) => {
      if (catFilter === 'singles_m') return d.eventType === 'singles' && d.gender === '남';
      if (catFilter === 'singles_f') return d.eventType === 'singles' && d.gender === '여';
      return d.eventType === 'team';
    });
  }, [dataset, catFilter]);

  const currentDiv: RawDivision = useMemo(() => {
    return dataset.divisions.find((d) => d.id === selectedDivId) || dataset.divisions[0];
  }, [dataset, selectedDivId]);

  const curGroupScores = groupScoresByDiv[currentDiv.id] || {};
  const curBracketScores = bracketScoresByDiv[currentDiv.id] || {};

  // 전체 부문 초고속 통합 검색
  const searchHits = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: SearchHit[] = [];
    for (const d of dataset.divisions) {
      for (const g of d.groups) {
        for (const e of g.entries) {
          const rosterText = (e.roster || []).map((r) => r.name).join(' ').toLowerCase();
          if (
            e.name.toLowerCase().includes(q) ||
            e.club.toLowerCase().includes(q) ||
            rosterText.includes(q)
          ) {
            hits.push({
              divisionId: d.id,
              divisionTitle: d.title,
              eventType: d.eventType,
              groupNo: g.groupNo,
              entry: e,
            });
            if (hits.length >= 40) return hits;
          }
        }
      }
    }
    return hits;
  }, [dataset, searchQuery]);

  // 현재 부문 예선 진행 현황
  const groupProgress = useMemo(() => {
    let completedGroups = 0;
    currentDiv.groups.forEach((g) => {
      if (computeGroupStandings(g, curGroupScores).isComplete) completedGroups++;
    });
    return { completedGroups, totalGroups: currentDiv.groups.length };
  }, [currentDiv, curGroupScores]);

  const curManualRanks = manualRanksByDiv[currentDiv.id] || {};

  // 예선 완전 동률 시 수동 순위 확정 (진행자 모드 전용 · 본선 대진표에 즉시 반영)
  const handleSelectManualRank = (groupNo: number, entryId: string, rank: number | null) => {
    if (!isHost) {
      setPinModalOpen(true);
      return;
    }
    setManualRanksByDiv((prev) => {
      const divMap = { ...(prev[currentDiv.id] || {}) };
      const gMap = { ...(divMap[groupNo] || {}) };
      if (rank === null) {
        delete gMap[entryId];
      } else {
        for (const [eid, rk] of Object.entries(gMap)) {
          if (eid !== entryId && rk === rank) delete gMap[eid];
        }
        gMap[entryId] = rank;
      }
      divMap[groupNo] = gMap;
      return { ...prev, [currentDiv.id]: divMap };
    });
    setSyncFlashMsg(
      rank === null
        ? '↩️ 수동 순위 확정을 해제했습니다.'
        : `✅ ${groupNo}조 순위를 ${rank}위로 확정했습니다. 본선 대진표에 즉시 반영됩니다.`
    );
    setTimeout(() => setSyncFlashMsg(null), 2600);
  };

  // 본선 토너먼트 실시간 자동 생성 (완전 동률 수동 확정 순위 포함)
  const mainBracket = useMemo(() => {
    return buildMainBracket(currentDiv, curGroupScores, curBracketScores, curManualRanks);
  }, [currentDiv, curGroupScores, curBracketScores, curManualRanks]);

  const handleCategoryChange = (cat: 'singles_m' | 'singles_f' | 'team') => {
    setCatFilter(cat);
    const first = dataset.divisions.find((d) => {
      if (cat === 'singles_m') return d.eventType === 'singles' && d.gender === '남';
      if (cat === 'singles_f') return d.eventType === 'singles' && d.gender === '여';
      return d.eventType === 'team';
    });
    if (first) {
      setSelectedDivId(first.id);
      setSelectedRoundIdx(0);
      setHighlightedGroupNo(null);
    }
  };

  const jumpToSearchHit = (hit: SearchHit) => {
    const targetDiv = dataset.divisions.find((d) => d.id === hit.divisionId);
    if (targetDiv) {
      if (targetDiv.eventType === 'team') setCatFilter('team');
      else if (targetDiv.gender === '여') setCatFilter('singles_f');
      else setCatFilter('singles_m');
    }
    setSelectedDivId(hit.divisionId);
    setStageTab('group');
    setHighlightedGroupNo(hit.groupNo);
    setExpandedGroups((prev) => ({ ...prev, [hit.groupNo]: true }));
    setSearchQuery('');
    setTimeout(() => {
      document.getElementById(`group-card-${hit.groupNo}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
  };

  const applyScore = (s1: number, s2: number) => {
    if (!scoreModal || !isHost) return;
    if (scoreModal.kind === 'group') {
      const nextGroup = {
        ...groupScoresByDiv,
        [currentDiv.id]: {
          ...(groupScoresByDiv[currentDiv.id] || {}),
          [scoreModal.key]: { s1, s2 },
        },
      };
      latestScoresRef.current = {
        groupScoresByDiv: nextGroup,
        bracketScoresByDiv,
        updatedAt: Date.now(),
      };
      setGroupScoresByDiv(nextGroup);
      liveRoomRef.current?.broadcastScoreDelta(
        currentDiv.id,
        'group',
        scoreModal.key,
        { s1, s2 },
        nextGroup,
        bracketScoresByDiv
      );
      if (dbConnected) {
        void ensureBoardSavedInDb(roomId, dataset).then((ok) => {
          if (ok) void upsertMatchScoreToDb(roomId, currentDiv.id, 'group', scoreModal.key, { s1, s2 });
        });
      }
    } else {
      const nextBracket = {
        ...bracketScoresByDiv,
        [currentDiv.id]: {
          ...(bracketScoresByDiv[currentDiv.id] || {}),
          [scoreModal.key]: { s1, s2 },
        },
      };
      latestScoresRef.current = {
        groupScoresByDiv,
        bracketScoresByDiv: nextBracket,
        updatedAt: Date.now(),
      };
      setBracketScoresByDiv(nextBracket);
      liveRoomRef.current?.broadcastScoreDelta(
        currentDiv.id,
        'bracket',
        scoreModal.key,
        { s1, s2 },
        groupScoresByDiv,
        nextBracket
      );
      if (dbConnected) {
        void ensureBoardSavedInDb(roomId, dataset).then((ok) => {
          if (ok) void upsertMatchScoreToDb(roomId, currentDiv.id, 'bracket', scoreModal.key, { s1, s2 });
        });
      }
    }
    setScoreModal(null);
  };

  const deleteCurrentModalScore = () => {
    if (!scoreModal || !isHost) return;
    if (scoreModal.kind === 'group') {
      const curDivMap = { ...(groupScoresByDiv[currentDiv.id] || {}) };
      delete curDivMap[scoreModal.key];
      const nextGroup = { ...groupScoresByDiv, [currentDiv.id]: curDivMap };
      commitFullScores(nextGroup, bracketScoresByDiv);
    } else {
      const curDivMap = { ...(bracketScoresByDiv[currentDiv.id] || {}) };
      delete curDivMap[scoreModal.key];
      const nextBracket = { ...bracketScoresByDiv, [currentDiv.id]: curDivMap };
      commitFullScores(groupScoresByDiv, nextBracket);
    }
    if (dbConnected) {
      void deleteSingleMatchScoreFromDb(roomId, currentDiv.id, scoreModal.kind, scoreModal.key);
    }
    setScoreModal(null);
    setSyncFlashMsg('🗑️ 해당 경기 점수가 초기화되었습니다.');
    setTimeout(() => setSyncFlashMsg(null), 2200);
  };

  // 데모용: 현재 부문 예선 전 경기 랜덤 자동 채우기 (본선 자동 진출 즉시 확인!)
  const simulateAllGroups = () => {
    if (!isHost) return;
    const next = simulateRandomGroupScores(currentDiv);
    const nextGroup = { ...groupScoresByDiv, [currentDiv.id]: next };
    const nextBracket = { ...bracketScoresByDiv, [currentDiv.id]: {} };
    commitFullScores(nextGroup, nextBracket);
  };

  // 데모용: 예선 미완료 시 예선까지 포함해 본선 결승 우승자까지 한 번에 랜덤 시뮬레이션!
  const simulateFullBracket = () => {
    if (!isHost) return;
    const baseGroupScores =
      groupProgress.completedGroups < groupProgress.totalGroups
        ? simulateRandomGroupScores(currentDiv)
        : curGroupScores;
    const nextBracketScores = simulateRandomBracketScores(currentDiv, baseGroupScores);
    const nextGroup = { ...groupScoresByDiv, [currentDiv.id]: baseGroupScores };
    const nextBracket = { ...bracketScoresByDiv, [currentDiv.id]: nextBracketScores };
    commitFullScores(nextGroup, nextBracket);
    setStageTab('bracket');
  };

  const resetDivisionScores = () => {
    if (!isHost) return;
    const nextGroup = { ...groupScoresByDiv, [currentDiv.id]: {} };
    const nextBracket = { ...bracketScoresByDiv, [currentDiv.id]: {} };
    commitFullScores(nextGroup, nextBracket);
    if (dbConnected) {
      void clearBoardScoresInDb(roomId, currentDiv.id);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      {/* Top Header (PC에서만 sticky, 모바일에서는 트리 대진표 시야 확보를 위해 일반 스크롤) */}
      <header className="md:sticky md:top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base md:text-lg font-black text-slate-900">
                  🏓 {dataset.tournamentTitle}
                </span>
                <span
                  className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                    liveStatus.connected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      liveStatus.connected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                  {liveStatus.connected
                    ? `실시간 중계${liveStatus.hostCount > 0 ? ` · 진행자 ${liveStatus.hostCount}` : ''}`
                    : isUploadedData
                    ? '📂 엑셀 업로드'
                    : '실시간 연결 중…'}
                </span>
              </div>
              {syncFlashMsg && (
                <div className="mt-1 inline-block text-[11px] font-black px-2.5 py-0.5 rounded-full bg-blue-600 text-white shadow-sm">
                  {syncFlashMsg}
                </div>
              )}
              <div className="text-xs font-semibold text-slate-500">
                단식 {stats.singlesPlayers.toLocaleString()}명 · 단체전 {stats.teamsCount.toLocaleString()}팀 ·{' '}
                {dataset.divisions.length}개 종목 (예선 3명 1조 → 상위 2명 본선 진출)
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* 👀 관전 전용 / ✏️ 진행자(PIN) 전환 버튼 */}
              {isHost ? (
                <button
                  onClick={switchToViewerMode}
                  className="inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black px-3 py-2 rounded-lg transition shadow-sm"
                  title="현재 진행자(편집 가능) 모드입니다. 클릭하면 안전한 관전 전용 모드로 전환됩니다."
                >
                  <Unlock className="w-3.5 h-3.5" /> 진행자 모드
                </button>
              ) : (
                <button
                  onClick={() => {
                    setPinInput('');
                    setPinError('');
                    setPinModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-extrabold px-3 py-2 rounded-lg transition"
                  title="현재 관전 전용(읽기 전용) 모드입니다. 본부석/심판은 클릭하여 PIN 인증 후 점수를 입력할 수 있습니다."
                >
                  <Lock className="w-3.5 h-3.5" /> 관전 전용
                </button>
              )}

              {/* 🏠 동호회 전용 리그전 (대덕밸리 등 동호회 자체 부수·상/하위부 본선) */}
              <Link
                to="/club/daedeok-valley"
                className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-3 py-2 rounded-lg transition shadow-sm"
                title="동호회 전용 리그전 (자체 부수 · 출석 체크 · 부수 균등 조편성 · 상/하위부 본선)"
              >
                🏠 동호회 리그
              </Link>

              {/* 🛠️ 새 대회 개설 · 웹 접수 · 자동 조편성 마법사 */}
              <Link
                to="/create"
                className="inline-flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black px-3 py-2 rounded-lg transition shadow-sm"
                title="새 대회 개설(자유 부문명·단식/복식/단체전) 및 웹 참가 접수·자동 조편성"
              >
                <PlusCircle className="w-3.5 h-3.5" /> 대회 개설
              </Link>

              {/* 🗄️ Supabase DB 저장된 대회 목록 · 전환 · 공유 링크 */}
              <button
                onClick={() => setSavedBoardsOpen(true)}
                className="inline-flex items-center gap-1 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-black px-3 py-2 rounded-lg transition shadow-sm"
                title="Supabase DB에 저장된 대회 목록 확인, 전환 및 공유 링크 복사"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    dbConnected ? 'bg-emerald-500' : 'bg-amber-400'
                  }`}
                />
                <Database className="w-3.5 h-3.5 text-indigo-600" /> 대회 목록
              </button>

              {/* 📊 대회 접수·진행 현황 대시보드 & 4시트 엑셀(.xlsx) 다운로드 */}
              <button
                onClick={() => setDashboardOpen(true)}
                className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-lg transition"
                title="종목별 진행 현황·동호회별 참가 현황 대시보드 보기 및 엑셀(.xlsx) 다운로드"
              >
                <BarChart3 className="w-3.5 h-3.5" /> 현황·엑셀
              </button>

              {/* 📸 AI 종이 기록지 스캐너 (Paper-to-Live) */}
              <button
                onClick={() => {
                  if (!isHost) {
                    setPinInput('');
                    setPinError('');
                    setPinModalOpen(true);
                    return;
                  }
                  setAiScanOpen(true);
                }}
                className="inline-flex items-center gap-1 bg-violet-600 hover:bg-violet-700 text-white text-xs font-black px-3 py-2 rounded-lg transition shadow-sm"
                title="종이 기록지 사진을 촬영해 AI로 예선 점수를 자동 입력합니다 (진행자 전용)"
              >
                <Camera className="w-3.5 h-3.5" /> AI 기록지
              </button>

              {/* 🖨️ 오프라인 하드카피 인쇄 센터 & 비상 백업 */}
              <button
                onClick={() => setPrintOpen(true)}
                className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3 py-2 rounded-lg transition"
                title="예선 조별 기록지, 본선 벽보 대진표, 동호회 체크인부, 체육관 QR 포스터 인쇄 및 JSON 백업"
              >
                <Printer className="w-3.5 h-3.5" /> 인쇄
              </button>

              {isHost && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleExcelUpload}
                    className="hidden"
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold px-2.5 py-2 rounded-lg transition"
                    title="테스트/이관용: 엑셀 대진표(.xlsx) 업로드"
                  >
                    <Upload className="w-3.5 h-3.5" /> 업로드
                  </button>
                  {isUploadedData && (
                    <button
                      onClick={restoreDefaultDataset}
                      className="inline-flex items-center gap-1 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold px-2.5 py-2 rounded-lg transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 기본 대회
                    </button>
                  )}
                </>
              )}
              <Link
                to="/tv/yuseong-15"
                className="inline-flex items-center gap-1 bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-lg"
              >
                <Tv className="w-3.5 h-3.5" /> TV 전광판
              </Link>
              <Link
                to="/admin"
                className="inline-flex items-center gap-1 bg-blue-600 text-white text-xs font-bold px-3 py-2 rounded-lg"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> 관리자
              </Link>
            </div>
          </div>

          {uploadNotice && (
            <div
              className={`mb-2.5 px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center justify-between gap-2 ${
                uploadNotice.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              <span>{uploadNotice.msg}</span>
              <button onClick={() => setUploadNotice(null)} className="opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Global Instant Search across 1,117 players + 193 teams */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="선수 이름 또는 동호회 검색 (예: 박만영, 대덕밸리, 티키타카, 박병재)…"
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-300 bg-slate-50 text-sm md:text-[15px] font-semibold focus:bg-white focus:border-blue-600 outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* Search Results Dropdown */}
            {searchQuery.trim() && (
              <div className="absolute left-0 right-0 top-12 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-80 overflow-y-auto z-50 divide-y divide-slate-100">
                {searchHits.length === 0 ? (
                  <div className="p-4 text-center text-sm font-bold text-slate-500">
                    "{searchQuery}" 검색 결과가 없습니다.
                  </div>
                ) : (
                  searchHits.map((h, i) => (
                    <button
                      key={`${h.entry.id}-${i}`}
                      onClick={() => jumpToSearchHit(h)}
                      className="w-full text-left px-4 py-3 hover:bg-blue-50 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-sm font-black text-slate-900">
                          {h.entry.name}{' '}
                          <span className="text-xs font-bold text-blue-600">{h.entry.grade}</span>
                          {h.eventType === 'singles' && (
                            <span className="text-xs font-semibold text-slate-500"> · {h.entry.club}</span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-slate-500">
                          {h.divisionTitle} · <strong>{h.groupNo}조</strong>
                          {h.entry.roster && h.entry.roster.length > 0 && (
                            <span> ({h.entry.roster.map((r) => r.name).join(', ')})</span>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-blue-600 shrink-0">조 이동 →</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-4 space-y-4">
        {/* 1. 종목 카테고리 + 세부 부문 선택 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
            {(
              [
                ['singles_m', `🏓 남자 단식 (${stats.mCount})`],
                ['singles_f', `🏓 여자 단식 (${stats.fCount})`],
                ['team', `🛡️ 단체전 (${stats.tCount})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => handleCategoryChange(k)}
                className={`py-2 rounded-lg text-xs md:text-sm font-extrabold transition ${
                  catFilter === k ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={currentDiv.id}
              onChange={(e) => {
                setSelectedDivId(e.target.value);
                setSelectedRoundIdx(0);
                setHighlightedGroupNo(null);
                setExpandedGroups({});
              }}
              className="flex-1 min-w-[240px] h-11 px-3 rounded-xl border-2 border-blue-200 bg-blue-50/40 text-sm md:text-base font-black text-slate-900 outline-none focus:border-blue-600"
            >
              {divisionsInCat.map((d) => {
                let b = 2;
                while (b < d.groups.length * 2) b *= 2;
                return (
                  <option key={d.id} value={d.id}>
                    {d.title} — {d.groups.length}조 · 본선 {b}강
                  </option>
                );
              })}
            </select>

            {isHost && (
              <>
                <button
                  onClick={simulateAllGroups}
                  className="h-11 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs md:text-sm font-black inline-flex items-center gap-1.5"
                  title="테스트용: 현재 부문 예선 점수를 랜덤 입력해 본선 진출을 즉시 확인합니다"
                >
                  <Zap className="w-4 h-4" /> 예선 자동 채우기
                </button>
                <button
                  onClick={simulateFullBracket}
                  className="h-11 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs md:text-sm font-black inline-flex items-center gap-1.5"
                  title="테스트용: 예선부터 본선 결승 우승자까지 랜덤 점수로 한 번에 채웁니다"
                >
                  <Dices className="w-4 h-4" /> 본선 랜덤 완성
                </button>
                <button
                  onClick={resetDivisionScores}
                  className="h-11 px-3 rounded-xl border border-slate-300 bg-white text-slate-600 text-xs font-extrabold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 초기화
                </button>
              </>
            )}
          </div>
        </div>

        {/* 2. 핵심 2대 탭 구분: [예선 조별리그] vs [본선 토너먼트] */}
        <div className="grid grid-cols-2 gap-2 bg-slate-200/80 p-1.5 rounded-2xl">
          <button
            onClick={() => setStageTab('group')}
            className={`py-3 rounded-xl text-sm md:text-base font-black inline-flex items-center justify-center gap-2 transition ${
              stageTab === 'group'
                ? 'bg-white text-blue-700 shadow-md'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>
              예선 조별리그 ({groupProgress.completedGroups}/{groupProgress.totalGroups}조 완료)
            </span>
          </button>
          <button
            onClick={() => setStageTab('bracket')}
            className={`py-3 rounded-xl text-sm md:text-base font-black inline-flex items-center justify-center gap-2 transition ${
              stageTab === 'bracket'
                ? 'bg-white text-blue-700 shadow-md'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span>본선 토너먼트 ({mainBracket.bracketSize}강)</span>
          </button>
        </div>

        {/* ================================================================= */}
        {/* TAB A: 예선 조별리그 (3명 1조 → 상위 2명 본선 진출) */}
        {/* ================================================================= */}
        {stageTab === 'group' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="text-xs font-bold text-slate-500">
                총 <strong className="text-slate-900">{currentDiv.groups.length}개 조</strong> ·{' '}
                {groupViewMode === 'compact'
                  ? '각 조 행을 클릭하면 상세 경기 점수를 펼치거나 입력할 수 있습니다.'
                  : '모든 조의 경기 스코어 카드를 펼쳐서 보고 있습니다.'}
              </div>

              <div className="flex items-center gap-1.5">
                {groupViewMode === 'compact' &&
                  Object.values(expandedGroups).some(Boolean) && (
                    <button
                      type="button"
                      onClick={() => setExpandedGroups({})}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-600"
                    >
                      모두 접기
                    </button>
                  )}
                <div className="inline-flex bg-white border border-slate-200 rounded-xl p-0.5 gap-0.5 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setGroupViewMode('compact')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 transition ${
                      groupViewMode === 'compact'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" /> 한줄 요약
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupViewMode('cards')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 transition ${
                      groupViewMode === 'cards'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" /> 카드 펼침
                  </button>
                </div>
              </div>
            </div>

            {groupViewMode === 'compact' ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-200 overflow-hidden">
                {currentDiv.groups.map((group) => (
                  <GroupLeagueCompactRow
                    key={group.groupNo}
                    group={group}
                    eventType={currentDiv.eventType}
                    scores={curGroupScores}
                    manualRanks={curManualRanks[group.groupNo]}
                    isHighlighted={highlightedGroupNo === group.groupNo}
                    isExpanded={Boolean(expandedGroups[group.groupNo])}
                    onToggleExpand={() =>
                      setExpandedGroups((prev) => ({
                        ...prev,
                        [group.groupNo]: !prev[group.groupNo],
                      }))
                    }
                    onOpenScoreModal={requestScoreModal}
                    onOpenTieBreak={setTieBreakModal}
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {currentDiv.groups.map((group) => (
                  <GroupLeagueCard
                    key={group.groupNo}
                    group={group}
                    eventType={currentDiv.eventType}
                    scores={curGroupScores}
                    manualRanks={curManualRanks[group.groupNo]}
                    isHighlighted={highlightedGroupNo === group.groupNo}
                    onOpenScoreModal={requestScoreModal}
                    onOpenTieBreak={setTieBreakModal}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB B: 본선 토너먼트 (예선 1·2위 자동 진출 + 라운드별 모바일/PC 카드) */}
        {/* ================================================================= */}
        {stageTab === 'bracket' && (
          <div className="space-y-3">
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-xs md:text-sm font-bold text-blue-900 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span>
                  🏆 본선 <strong>{mainBracket.bracketSize}강</strong> (예선 {currentDiv.groups.length}개조 상위 2
                  {currentDiv.eventType === 'team' ? '팀' : '명'} = {currentDiv.groups.length * 2}
                  {currentDiv.eventType === 'team' ? '팀' : '명'} 진출 · 같은 조 결승 전 재대결 회피)
                </span>
                {groupProgress.completedGroups < groupProgress.totalGroups && (
                  <div className="text-xs text-blue-700 mt-0.5">
                    ※ 예선 탭에서 점수 입력(또는 ⚡ 자동 채우기) 시 진출자가 자동 배치됩니다
                  </div>
                )}
              </div>

              {/* PC 트리 대진표 / 모바일 라운드 카드 전환 스위치 */}
              <div className="inline-flex bg-white/90 border border-blue-200 rounded-xl p-1 gap-1 shrink-0">
                <button
                  onClick={() => setBracketViewMode('tree')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 transition ${
                    bracketViewMode === 'tree'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5" /> 트리 대진표
                </button>
                <button
                  onClick={() => setBracketViewMode('cards')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1 transition ${
                    bracketViewMode === 'cards'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" /> 라운드 카드
                </button>
              </div>
            </div>

            {bracketViewMode === 'tree' ? (
              <BracketTreeView
                rounds={mainBracket.rounds}
                champion={mainBracket.champion}
                eventType={currentDiv.eventType}
                onSimulateBracket={isHost ? simulateFullBracket : undefined}
                onSelectMatch={(m) =>
                  requestScoreModal({
                    kind: 'bracket',
                    key: m.matchId,
                    title: `본선 ${m.roundName} ${m.matchNo}경기 결과 입력`,
                    p1Label: m.slot1.entry!.name,
                    p2Label: m.slot2.entry!.name,
                    isFinal: m.roundName === '결승',
                  })
                }
              />
            ) : (
              <BracketRoundCards
                rounds={mainBracket.rounds}
                selectedRoundIdx={selectedRoundIdx}
                onSelectRoundIdx={setSelectedRoundIdx}
                eventType={currentDiv.eventType}
                onSelectMatch={(m) =>
                  requestScoreModal({
                    kind: 'bracket',
                    key: m.matchId,
                    title: `본선 ${m.roundName} ${m.matchNo}경기 결과 입력`,
                    p1Label: m.slot1.entry!.name,
                    p2Label: m.slot2.entry!.name,
                    isFinal: m.roundName === '결승',
                  })
                }
              />
            )}
          </div>
        )}
      </main>

      {/* 공용 원터치 세트 스코어 입력 모달 */}
      <ScoreInputModal
        modal={scoreModal}
        hasExistingScore={Boolean(
          scoreModal &&
            (scoreModal.kind === 'group'
              ? curGroupScores[scoreModal.key]
              : curBracketScores[scoreModal.key])
        )}
        onClose={() => setScoreModal(null)}
        onApply={applyScore}
        onDeleteScore={deleteCurrentModalScore}
      />

      {/* 공용 동률 판정 근거 & 완전 동률 수동 순위 확정 모달 */}
      <TieBreakModal
        target={tieBreakModal}
        canEditManualRank={isHost}
        onSelectManualRank={handleSelectManualRank}
        onClose={() => setTieBreakModal(null)}
      />

      {/* 공용 통합 통계 대시보드 & 4시트 엑셀(.xlsx) & DB 마감 정산 모달 */}
      <TournamentDashboardModal
        open={dashboardOpen}
        onClose={() => setDashboardOpen(false)}
        dataset={dataset}
        groupScoresByDiv={groupScoresByDiv}
        bracketScoresByDiv={bracketScoresByDiv}
        boardSlug={roomId}
        isHost={isHost}
        dbConnected={dbConnected}
        onJumpToDivision={(divId) => {
          const target = dataset.divisions.find((d) => d.id === divId);
          if (target) {
            if (target.eventType === 'team') setCatFilter('team');
            else if (target.gender === '여') setCatFilter('singles_f');
            else setCatFilter('singles_m');
            setSelectedDivId(divId);
            setSelectedRoundIdx(0);
          }
        }}
      />

      {/* 오프라인 하드카피 인쇄 센터 & JSON 백업/복원 모달 */}
      <PrintCenterModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        dataset={dataset}
        currentDiv={currentDiv}
        groupScoresByDiv={groupScoresByDiv}
        bracketScoresByDiv={bracketScoresByDiv}
        onRestoreBackup={(gScores, bScores) => commitFullScores(gScores, bScores)}
      />

      {/* 📸 AI 종이 기록지 스캐너 모달 */}
      <AiScoresheetModal
        open={aiScanOpen}
        onClose={() => setAiScanOpen(false)}
        division={currentDiv}
        onApplyGroupScores={(groupNo, scores) => {
          const nextGroup = {
            ...groupScoresByDiv,
            [currentDiv.id]: {
              ...(groupScoresByDiv[currentDiv.id] || {}),
              ...scores,
            },
          };
          commitFullScores(nextGroup, bracketScoresByDiv);
          setStageTab('group');
          setHighlightedGroupNo(groupNo);
          setExpandedGroups((prev) => ({ ...prev, [groupNo]: true }));
          setSyncFlashMsg(`📸 ${groupNo}조 AI 기록지 점수 실시간 반영 완료!`);
          setTimeout(() => setSyncFlashMsg(null), 2800);
          setTimeout(() => {
            document.getElementById(`group-card-${groupNo}`)?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          }, 120);
        }}
      />

      {/* 🗄️ Supabase DB 저장 대회 목록 모달 */}
      <SavedBoardsModal
        open={savedBoardsOpen}
        onClose={() => setSavedBoardsOpen(false)}
        currentSlug={roomId}
        currentTitle={dataset.tournamentTitle}
        isHost={isHost}
        onSelectDefault={restoreDefaultDataset}
        onSelectBoard={(slug) => {
          setSearchParams({ t: slug });
        }}
        onSaveCurrentToDb={async () => {
          const slug = roomId === 'daejeon_8th_live' ? 'daejeon_8th_live' : urlBoardSlug || generateBoardSlug('t');
          const saved = await saveBoardToDb({ slug, dataset });
          if (saved.ok) {
            boardEnsuredRef.current.add(slug);
            await upsertBulkScoresToDb(slug, groupScoresByDiv, bracketScoresByDiv);
            if (slug !== 'daejeon_8th_live' && slug !== urlBoardSlug) {
              setSearchParams({ t: slug });
            }
            setSyncFlashMsg(`☁️ "${dataset.tournamentTitle}" 대회 및 스코어가 DB에 저장되었습니다!`);
            setTimeout(() => setSyncFlashMsg(null), 2600);
          }
        }}
      />

      {/* 진행자(PIN) 인증 모달 */}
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
                <Lock className="w-4 h-4 text-amber-500" /> 진행자(본부석) PIN 인증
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
              500명 동시 관전 시 오터치를 막기 위해 일반 접속은 관전 전용입니다. 진행자 PIN을 입력해 주세요. (테스트 PIN: <b>1111</b>)
            </p>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError('');
              }}
              placeholder="PIN 4자리 (1111)"
              className="w-full h-11 px-3 rounded-xl border-2 border-slate-300 focus:border-blue-600 text-center text-lg font-black tracking-widest outline-none"
            />
            {pinError && <div className="text-xs font-bold text-rose-600">{pinError}</div>}
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black transition"
            >
              진행자 모드 켜기
            </button>
          </form>
        </div>
      )}
      {/* 하단 플로팅 토스트 (스크롤 위치와 무관하게 실시간 알림 항상 표시) */}
      {syncFlashMsg && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-900/95 text-white text-xs sm:text-sm font-black shadow-2xl border border-slate-700 whitespace-nowrap max-w-[92vw] truncate">
          {syncFlashMsg}
        </div>
      )}
    </div>
  );
}
