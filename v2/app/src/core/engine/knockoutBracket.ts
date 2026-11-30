// v2/app/src/core/engine/knockoutBracket.ts
// ITTF 표준 재귀 시드 배치(8강~256강) + 같은 조 반대편 반구 100% 보장 + 입상(우승~8강) 집계 모듈

import { computeGroupStandings } from './groupLeague';
import {
  isCoChampionScore,
  type BracketMatch,
  type BracketRound,
  type BracketSlot,
  type GroupMatchScore,
  type PlacementRank,
  type PodiumSummary,
  type RawDivision,
} from './types';

export function getRoundName(matchCountInRound: number): string {
  if (matchCountInRound === 1) return '결승';
  if (matchCountInRound === 2) return '4강';
  if (matchCountInRound === 4) return '8강';
  if (matchCountInRound === 8) return '16강';
  if (matchCountInRound === 16) return '32강';
  if (matchCountInRound === 32) return '64강';
  if (matchCountInRound === 64) return '128강';
  return `${matchCountInRound * 2}강`;
}

/**
 * ITTF / 올림픽 / 대덕밸리 표준 시드 포지션 배열 생성 (2강~256강 자동 대응)
 * - 1번 시드 최상단(index 0), 2번 시드 최하단(index B-1) -> 결승에서만 만남
 * - BYE(seedNum > qualifiersCount)는 1번 시드부터 우선 배정되며 BYE vs BYE는 0건 보장
 */
export function generateStandardSeedPositions(B: number): number[] {
  let arr = [1, 2];
  while (arr.length < B) {
    const nextSize = arr.length * 2;
    const next: number[] = [];
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      const opp = nextSize + 1 - s;
      if (i % 2 === 0) {
        next.push(s, opp);
      } else {
        next.push(opp, s);
      }
    }
    arr = next;
  }
  return arr;
}

export function buildMainBracket(
  division: RawDivision,
  groupScores: Record<string, GroupMatchScore>,
  bracketScores: Record<string, GroupMatchScore>,
  manualRanksByGroup?: Record<number, Record<string, number>>
): {
  bracketSize: number;
  rounds: BracketRound[];
  champion: BracketSlot | null;
  coChampions?: BracketSlot[];
} {
  const G = division.groups.length;
  const qualifiersCount = G * 2;
  let B = 2;
  while (B < qualifiersCount) B *= 2;
  const totalRounds = Math.log2(B);

  const winners1: BracketSlot[] = [];
  const runners2ByGroup = new Map<number, BracketSlot>();

  division.groups.forEach((g) => {
    const { standings, isComplete } = computeGroupStandings(
      g,
      groupScores,
      2,
      manualRanksByGroup?.[g.groupNo]
    );
    const first = isComplete && standings[0] ? standings[0].entry : null;
    const second = isComplete && standings[1] ? standings[1].entry : null;
    winners1.push({
      label: `${g.groupNo}조 1위`,
      isBye: false,
      entry: first,
      groupNo: g.groupNo,
      groupRank: 1,
    });
    runners2ByGroup.set(g.groupNo, {
      label: `${g.groupNo}조 2위`,
      isBye: false,
      entry: second,
      groupNo: g.groupNo,
      groupRank: 2,
    });
  });

  const seedPositions = generateStandardSeedPositions(B);
  const halfB = B / 2;

  const seedToSlot = new Map<number, BracketSlot>();
  const topHalfWinnerGroups: number[] = [];
  const bottomHalfWinnerGroups: number[] = [];

  seedPositions.forEach((seedNum, slotIdx) => {
    if (seedNum <= G) {
      const w = winners1[seedNum - 1];
      seedToSlot.set(seedNum, w);
      if (slotIdx < halfB) topHalfWinnerGroups.push(w.groupNo!);
      else bottomHalfWinnerGroups.push(w.groupNo!);
    }
  });

  // ITTF 규정: 같은 조 1위와 2위는 반대편 반구(Top <-> Bottom Half) 배치
  const topRunnerSeeds: number[] = [];
  const bottomRunnerSeeds: number[] = [];
  seedPositions.forEach((seedNum, slotIdx) => {
    if (seedNum > G && seedNum <= qualifiersCount) {
      if (slotIdx < halfB) topRunnerSeeds.push(seedNum);
      else bottomRunnerSeeds.push(seedNum);
    }
  });

  const forTopHalf = [...bottomHalfWinnerGroups].reverse();
  const forBottomHalf = [...topHalfWinnerGroups].reverse();

  const remainingSeeds: number[] = [];
  topRunnerSeeds.forEach((seedNum, i) => {
    const gno = forTopHalf[i];
    if (gno !== undefined) seedToSlot.set(seedNum, runners2ByGroup.get(gno)!);
    else remainingSeeds.push(seedNum);
  });
  bottomRunnerSeeds.forEach((seedNum, i) => {
    const gno = forBottomHalf[i];
    if (gno !== undefined) seedToSlot.set(seedNum, runners2ByGroup.get(gno)!);
    else remainingSeeds.push(seedNum);
  });

  const assignedGroups = new Set<number>();
  for (const [s, slot] of seedToSlot.entries()) {
    if (s > G && slot.groupNo !== undefined) assignedGroups.add(slot.groupNo);
  }
  const unassignedRunners = division.groups
    .map((g) => g.groupNo)
    .filter((gno) => !assignedGroups.has(gno));
  remainingSeeds.forEach((seedNum, i) => {
    const gno = unassignedRunners[i];
    if (gno !== undefined) seedToSlot.set(seedNum, runners2ByGroup.get(gno)!);
  });

  const slots: BracketSlot[] = seedPositions.map((seedNum) => {
    return seedToSlot.get(seedNum) || { label: 'BYE', isBye: true, entry: null };
  });

  const rounds: BracketRound[] = [];
  let prevRoundWinners: BracketSlot[] = [];

  for (let r = 0; r < totalRounds; r++) {
    const matchCount = B / Math.pow(2, r + 1);
    const roundName = getRoundName(matchCount);
    const roundMatches: BracketMatch[] = [];
    const curWinners: BracketSlot[] = [];

    for (let m = 0; m < matchCount; m++) {
      const matchId = `R${r + 1}-${m + 1}`;
      const slot1: BracketSlot =
        r === 0
          ? slots[m * 2]
          : prevRoundWinners[m * 2] || {
              label: `${getRoundName(matchCount * 2)} ${m * 2 + 1}승자`,
              isBye: false,
              entry: null,
            };
      const slot2: BracketSlot =
        r === 0
          ? slots[m * 2 + 1]
          : prevRoundWinners[m * 2 + 1] || {
              label: `${getRoundName(matchCount * 2)} ${m * 2 + 2}승자`,
              isBye: false,
              entry: null,
            };

      let winner: BracketSlot | undefined;
      const sc = bracketScores[matchId];
      const isFinalMatch = r === totalRounds - 1;
      const isCoChampion = Boolean(
        isFinalMatch && sc && isCoChampionScore(sc) && slot1.entry && slot2.entry
      );

      if (slot1.isBye && !slot2.isBye) {
        winner = slot2;
      } else if (slot2.isBye && !slot1.isBye) {
        winner = slot1;
      } else if (isCoChampion) {
        winner = slot1;
      } else if (sc && slot1.entry && slot2.entry) {
        winner = sc.s1 >= sc.s2 ? slot1 : slot2;
      }

      roundMatches.push({
        matchId,
        roundIndex: r,
        roundName,
        matchNo: m + 1,
        slot1,
        slot2,
        score: sc,
        winner,
        isCoChampion,
      });

      curWinners.push(
        winner || {
          label: `${roundName} ${m + 1}승자`,
          isBye: false,
          entry: null,
        }
      );
    }

    rounds.push({ roundName, matches: roundMatches });
    prevRoundWinners = curWinners;
  }

  const finalMatch = rounds[rounds.length - 1]?.matches[0];
  return {
    bracketSize: B,
    rounds,
    champion: finalMatch?.winner || null,
    coChampions:
      finalMatch?.isCoChampion && finalMatch.slot1.entry && finalMatch.slot2.entry
        ? [finalMatch.slot1, finalMatch.slot2]
        : undefined,
  };
}

/**
 * 토너먼트 라운드 배열로부터 최종 성적(우승 / 준우승 / 4강 / 8강 / 16강 / 32강 / 64강 / 128강) 자동 집계
 */
export function computePodiumAndPlacements(rounds: BracketRound[]): {
  placementMap: Map<string, PlacementRank>;
  podium: PodiumSummary;
} {
  const placementMap = new Map<string, PlacementRank>();
  const podium: PodiumSummary = { champion: null, runnerUp: null, semis: [], quarters: [] };

  const L = rounds.length;
  if (L === 0) return { placementMap, podium };

  // 결승 -> 우승 / 준우승 (또는 공동우승!)
  const finalMatch = rounds[L - 1]?.matches[0];
  if (finalMatch?.isCoChampion && finalMatch.slot1.entry && finalMatch.slot2.entry) {
    podium.champion = finalMatch.slot1.entry;
    podium.coChampions = [finalMatch.slot1.entry, finalMatch.slot2.entry];
    podium.runnerUp = null;
    placementMap.set(finalMatch.slot1.entry.id, '우승');
    placementMap.set(finalMatch.slot2.entry.id, '우승');
  } else if (finalMatch?.winner?.entry) {
    podium.champion = finalMatch.winner.entry;
    placementMap.set(finalMatch.winner.entry.id, '우승');
    const loser = finalMatch.winner === finalMatch.slot1 ? finalMatch.slot2 : finalMatch.slot1;
    if (loser?.entry) {
      podium.runnerUp = loser.entry;
      placementMap.set(loser.entry.id, '준우승');
    }
  }

  // 결승 이전 모든 라운드(4강, 8강, 16강, 32강, 64강, 128강) 탈락자 성적 자동 기록
  for (let rIdx = L - 2; rIdx >= 0; rIdx--) {
    const r = rounds[rIdx];
    const rankLabel = r.roundName as PlacementRank;
    r.matches.forEach((m) => {
      if (!m.winner) return;
      const loser = m.winner === m.slot1 ? m.slot2 : m.slot1;
      if (loser?.entry && !placementMap.has(loser.entry.id)) {
        placementMap.set(loser.entry.id, rankLabel);
        if (rankLabel === '4강') podium.semis.push(loser.entry);
        else if (rankLabel === '8강') podium.quarters.push(loser.entry);
      }
    });
  }

  return { placementMap, podium };
}
