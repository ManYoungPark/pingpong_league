// v2/app/src/core/engine/simulator.ts
// 예선 풀리그 & 본선 토너먼트 전체 랜덤 시뮬레이션 유틸리티

import { getGroupMatchPairs } from './groupLeague';
import { buildMainBracket } from './knockoutBracket';
import type { GroupMatchScore, RawDivision } from './types';

const RANDOM_SCORES: GroupMatchScore[] = [
  { s1: 3, s2: 0 },
  { s1: 3, s2: 1 },
  { s1: 3, s2: 2 },
  { s1: 0, s2: 3 },
  { s1: 1, s2: 3 },
  { s1: 2, s2: 3 },
];

export function pickRandomSetScore(): GroupMatchScore {
  return RANDOM_SCORES[Math.floor(Math.random() * RANDOM_SCORES.length)];
}

export function simulateRandomGroupScores(division: RawDivision): Record<string, GroupMatchScore> {
  const scores: Record<string, GroupMatchScore> = {};
  division.groups.forEach((g) => {
    getGroupMatchPairs(g).forEach((p) => {
      scores[p.matchKey] = pickRandomSetScore();
    });
  });
  return scores;
}

export function simulateRandomBracketScores(
  division: RawDivision,
  groupScores: Record<string, GroupMatchScore>
): Record<string, GroupMatchScore> {
  const bracketScores: Record<string, GroupMatchScore> = {};
  const initial = buildMainBracket(division, groupScores, bracketScores);
  const totalRounds = initial.rounds.length;

  for (let r = 0; r < totalRounds; r++) {
    const snap = buildMainBracket(division, groupScores, bracketScores);
    const round = snap.rounds[r];
    if (!round) continue;
    for (const m of round.matches) {
      if (!m.slot1.isBye && !m.slot2.isBye && m.slot1.entry && m.slot2.entry) {
        bracketScores[m.matchId] = pickRandomSetScore();
      }
    }
  }
  return bracketScores;
}
