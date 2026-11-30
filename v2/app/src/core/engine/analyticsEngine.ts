// v2/app/src/core/engine/analyticsEngine.ts
// 오픈 탁구대회 & 동호회 리그 공용 통계/대시보드 분석 엔진 (React 비의존 순수 모듈)
// - 종목별 입상(우승/공동우승/준우승/공동 3등/8강) 집계
// - 동호회별 메달 & 승률 순위표
// - 개인별 전적·승률·세트득실·최고성적 랭킹
// - 1:1 상대전적(H2H) 로그 및 맞대결 검색

import { getGroupMatchPairs } from './groupLeague';
import { buildMainBracket, computePodiumAndPlacements } from './knockoutBracket';
import {
  isCoChampionScore,
  type DaejeonTournamentDataset,
  type GroupMatchScore,
  type RawEntry,
} from './types';

export interface DivisionPodiumRow {
  divId: string;
  divTitle: string;
  eventType: 'singles' | 'team';
  champions: RawEntry[];
  isCoChampion: boolean;
  runnerUp: RawEntry | null;
  thirds: RawEntry[];
  quarters: RawEntry[];
}

export interface ClubRankingRow {
  club: string;
  entriesCount: number;
  golds: number;
  silvers: number;
  bronzes: number;
  quarters: number;
  wins: number;
  losses: number;
  winRate: number;
  medalPoints: number;
}

export interface H2HMatchRecord {
  divId: string;
  divTitle: string;
  kind: 'group' | 'bracket';
  matchKey: string;
  roundLabel: string;
  p1Key: string;
  p1Name: string;
  p1Club: string;
  p2Key: string;
  p2Name: string;
  p2Club: string;
  s1: number;
  s2: number;
  winnerKey: string; // 공동우승 시 'CO_CHAMPION'
  winnerName: string;
  isCoChampion: boolean;
}

export interface PlayerStatRow {
  key: string; // `${name}::${club}`
  name: string;
  club: string;
  grade: string;
  divIds: string[];
  played: number;
  wins: number;
  losses: number;
  setsWon: number;
  setsLost: number;
  setDiff: number;
  winRate: number;
  bestPlacement: string;
  bestPlacementRank: number; // 낮을수록 높음 (1=우승, 2=준우승, 3=공동3등, 4=8강, 99=미입상)
}

export interface BoardAnalyticsResult {
  kpis: {
    totalDivisions: number;
    finishedDivisions: number;
    totalEntries: number;
    totalMatches: number;
    completedMatches: number;
    completionPct: number;
  };
  podiumByDiv: DivisionPodiumRow[];
  clubRankings: ClubRankingRow[];
  playerStats: PlayerStatRow[];
  h2hLogs: H2HMatchRecord[];
}

export function makePlayerKey(entry: Pick<RawEntry, 'name' | 'club'>): string {
  return `${entry.name.trim()}::${(entry.club || '무소속').trim()}`;
}

function placementRankOrder(label: string): number {
  if (label === '우승' || label === '공동우승') return 1;
  if (label === '준우승') return 2;
  if (label === '공동 3등' || label === '4강') return 3;
  if (label === '8강') return 4;
  return 99;
}

/**
 * 대회(또는 동호회 리그) 전체 데이터를 한 번에 분석해 대시보드·DB 정산용 통계 객체를 생성합니다.
 */
export function computeBoardAnalytics(
  dataset: DaejeonTournamentDataset,
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>,
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>
): BoardAnalyticsResult {
  let totalEntries = 0;
  let totalMatches = 0;
  let completedMatches = 0;
  let finishedDivisions = 0;

  const podiumByDiv: DivisionPodiumRow[] = [];
  const h2hLogs: H2HMatchRecord[] = [];

  const clubMap = new Map<string, ClubRankingRow>();
  const playerMap = new Map<string, PlayerStatRow>();

  const ensureClub = (clubName: string) => {
    const c = (clubName || '무소속').trim() || '무소속';
    let row = clubMap.get(c);
    if (!row) {
      row = {
        club: c,
        entriesCount: 0,
        golds: 0,
        silvers: 0,
        bronzes: 0,
        quarters: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        medalPoints: 0,
      };
      clubMap.set(c, row);
    }
    return row;
  };

  const ensurePlayer = (entry: RawEntry, divId: string) => {
    const key = makePlayerKey(entry);
    let row = playerMap.get(key);
    if (!row) {
      row = {
        key,
        name: entry.name,
        club: (entry.club || '무소속').trim() || '무소속',
        grade: entry.grade || '',
        divIds: [divId],
        played: 0,
        wins: 0,
        losses: 0,
        setsWon: 0,
        setsLost: 0,
        setDiff: 0,
        winRate: 0,
        bestPlacement: '',
        bestPlacementRank: 99,
      };
      playerMap.set(key, row);
    } else if (!row.divIds.includes(divId)) {
      row.divIds.push(divId);
    }
    return row;
  };

  const recordMatch = (
    divId: string,
    divTitle: string,
    kind: 'group' | 'bracket',
    matchKey: string,
    roundLabel: string,
    e1: RawEntry,
    e2: RawEntry,
    sc: GroupMatchScore,
    isCoChampion = false
  ) => {
    const p1 = ensurePlayer(e1, divId);
    const p2 = ensurePlayer(e2, divId);
    const c1 = ensureClub(e1.club);
    const c2 = ensureClub(e2.club);

    if (isCoChampion) {
      h2hLogs.push({
        divId,
        divTitle,
        kind,
        matchKey,
        roundLabel,
        p1Key: p1.key,
        p1Name: e1.name,
        p1Club: p1.club,
        p2Key: p2.key,
        p2Name: e2.name,
        p2Club: p2.club,
        s1: sc.s1,
        s2: sc.s2,
        winnerKey: 'CO_CHAMPION',
        winnerName: '공동우승',
        isCoChampion: true,
      });
      return;
    }

    p1.played++;
    p2.played++;
    p1.setsWon += sc.s1;
    p1.setsLost += sc.s2;
    p2.setsWon += sc.s2;
    p2.setsLost += sc.s1;

    const p1Won = sc.s1 >= sc.s2;
    if (p1Won) {
      p1.wins++;
      p2.losses++;
      c1.wins++;
      c2.losses++;
    } else {
      p2.wins++;
      p1.losses++;
      c2.wins++;
      c1.losses++;
    }

    h2hLogs.push({
      divId,
      divTitle,
      kind,
      matchKey,
      roundLabel,
      p1Key: p1.key,
      p1Name: e1.name,
      p1Club: p1.club,
      p2Key: p2.key,
      p2Name: e2.name,
      p2Club: p2.club,
      s1: sc.s1,
      s2: sc.s2,
      winnerKey: p1Won ? p1.key : p2.key,
      winnerName: p1Won ? e1.name : e2.name,
      isCoChampion: false,
    });
  };

  for (const div of dataset.divisions) {
    const gScores = groupScoresByDiv[div.id] || {};
    const bScores = bracketScoresByDiv[div.id] || {};

    // 1. 예선 조별리그 집계
    for (const g of div.groups) {
      for (const e of g.entries) {
        totalEntries++;
        ensureClub(e.club).entriesCount++;
        ensurePlayer(e, div.id);
      }
      const pairs = getGroupMatchPairs(g);
      totalMatches += pairs.length;
      for (const p of pairs) {
        const sc = gScores[p.matchKey];
        if (sc) {
          completedMatches++;
          recordMatch(div.id, div.title, 'group', p.matchKey, `예선 ${g.groupNo}조`, p.e1, p.e2, sc);
        }
      }
    }

    // 2. 본선 토너먼트 집계
    const bracket = buildMainBracket(div, gScores, bScores);
    for (const r of bracket.rounds) {
      for (const m of r.matches) {
        if (m.slot1.isBye || m.slot2.isBye) continue;
        totalMatches++;
        if (m.score && m.slot1.entry && m.slot2.entry) {
          completedMatches++;
          recordMatch(
            div.id,
            div.title,
            'bracket',
            m.matchId,
            `본선 ${m.roundName}`,
            m.slot1.entry,
            m.slot2.entry,
            m.score,
            Boolean(m.isCoChampion || isCoChampionScore(m.score))
          );
        }
      }
    }

    // 3. 입상 집계 (우승/공동우승 · 준우승 · 공동 3등 · 8강)
    const { podium } = computePodiumAndPlacements(bracket.rounds);
    const isCoChampion = Boolean(podium.coChampions && podium.coChampions.length === 2);
    const champions = isCoChampion
      ? podium.coChampions!
      : podium.champion
      ? [podium.champion]
      : [];

    if (champions.length > 0) finishedDivisions++;

    const applyPlacement = (entry: RawEntry, label: string, medalType: 'g' | 's' | 'b' | 'q') => {
      const p = ensurePlayer(entry, div.id);
      const order = placementRankOrder(label);
      if (order < p.bestPlacementRank) {
        p.bestPlacementRank = order;
        p.bestPlacement = label;
      }
      const c = ensureClub(entry.club);
      if (medalType === 'g') {
        c.golds++;
        c.medalPoints += 4;
      } else if (medalType === 's') {
        c.silvers++;
        c.medalPoints += 3;
      } else if (medalType === 'b') {
        c.bronzes++;
        c.medalPoints += 2;
      } else {
        c.quarters++;
        c.medalPoints += 1;
      }
    };

    champions.forEach((e) => applyPlacement(e, isCoChampion ? '공동우승' : '우승', 'g'));
    if (podium.runnerUp) applyPlacement(podium.runnerUp, '준우승', 's');
    podium.semis.forEach((e) => applyPlacement(e, '공동 3등', 'b'));
    podium.quarters.forEach((e) => applyPlacement(e, '8강', 'q'));

    podiumByDiv.push({
      divId: div.id,
      divTitle: div.title,
      eventType: div.eventType,
      champions,
      isCoChampion,
      runnerUp: podium.runnerUp,
      thirds: podium.semis,
      quarters: podium.quarters,
    });
  }

  // 동호회 랭킹 정렬 (메달 포인트 -> 금 -> 은 -> 동 -> 승수 -> 참가자수)
  const clubRankings = Array.from(clubMap.values())
    .map((c) => {
      const total = c.wins + c.losses;
      return { ...c, winRate: total > 0 ? Math.round((c.wins / total) * 1000) / 10 : 0 };
    })
    .sort(
      (a, b) =>
        b.medalPoints - a.medalPoints ||
        b.golds - a.golds ||
        b.silvers - a.silvers ||
        b.bronzes - a.bronzes ||
        b.wins - a.wins ||
        b.entriesCount - a.entriesCount
    );

  // 개인 전적 랭킹 정렬 (입상 등급 -> 승수 -> 승률 -> 세트득실)
  const playerStats = Array.from(playerMap.values())
    .map((p) => ({
      ...p,
      setDiff: p.setsWon - p.setsLost,
      winRate: p.played > 0 ? Math.round((p.wins / p.played) * 1000) / 10 : 0,
    }))
    .sort(
      (a, b) =>
        a.bestPlacementRank - b.bestPlacementRank ||
        b.wins - a.wins ||
        b.winRate - a.winRate ||
        b.setDiff - a.setDiff ||
        a.name.localeCompare(b.name, 'ko')
    );

  return {
    kpis: {
      totalDivisions: dataset.divisions.length,
      finishedDivisions,
      totalEntries,
      totalMatches,
      completedMatches,
      completionPct: totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0,
    },
    podiumByDiv,
    clubRankings,
    playerStats,
    h2hLogs,
  };
}

/** 두 선수 간 1:1 상대전적(H2H) 계산 */
export function computeHeadToHead(
  h2hLogs: H2HMatchRecord[],
  playerKeyA: string,
  playerKeyB: string
): {
  aWins: number;
  bWins: number;
  aSets: number;
  bSets: number;
  matches: H2HMatchRecord[];
} {
  let aWins = 0;
  let bWins = 0;
  let aSets = 0;
  let bSets = 0;
  const matches: H2HMatchRecord[] = [];

  if (!playerKeyA || !playerKeyB || playerKeyA === playerKeyB) {
    return { aWins, bWins, aSets, bSets, matches };
  }

  for (const m of h2hLogs) {
    const direct = m.p1Key === playerKeyA && m.p2Key === playerKeyB;
    const reversed = m.p1Key === playerKeyB && m.p2Key === playerKeyA;
    if (!direct && !reversed) continue;

    matches.push(m);
    if (m.isCoChampion) continue;

    const sa = direct ? m.s1 : m.s2;
    const sb = direct ? m.s2 : m.s1;
    aSets += sa;
    bSets += sb;
    if (sa > sb) aWins++;
    else if (sb > sa) bWins++;
  }

  return { aWins, bWins, aSets, bSets, matches };
}
