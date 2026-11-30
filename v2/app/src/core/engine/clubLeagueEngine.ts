// v2/app/src/core/engine/clubLeagueEngine.ts
// 동호회 전용 리그전 코어 엔진 (대덕밸리 index.html 핵심 규칙 이식 + 멀티 동호회 재사용)
// - 동호회 자체 부수(1~7부·선수부·희망부) 기반 균등 스네이크 조편성
// - 예선 1회 진행 -> 각 조 상위 절반(Math.round(n/2)) = 상위부 본선 / 나머지 = 하위부 본선 자동 분리
// - 기존 v2 knockoutBracket (ITTF 시드 + 같은 조 회피 + 공동우승) 100% 재사용!

import { computeGroupStandings } from './groupLeague';
import { generateStandardSeedPositions } from './knockoutBracket';
import {
  isCoChampionScore,
  type BracketMatch,
  type BracketRound,
  type BracketSlot,
  type DaejeonTournamentDataset,
  type GroupMatchScore,
  type RawEntry,
  type RawGroup,
} from './types';

export interface ClubMember {
  id: string;
  name: string;
  grade: string; // 예: '1부'~'7부', '선수부', '희망부'
  gradeNum: number; // 0(선수부), 1~7, 8(희망부)
  active: boolean;
}

export type ClubOfficerRole = '회장' | '부회장' | '경기이사';

export const CLUB_GRADE_OPTIONS: { label: string; num: number }[] = [
  { label: '선수부', num: 0 },
  { label: '1부', num: 1 },
  { label: '2부', num: 2 },
  { label: '3부', num: 3 },
  { label: '4부', num: 4 },
  { label: '5부', num: 5 },
  { label: '6부', num: 6 },
  { label: '7부', num: 7 },
  { label: '희망부', num: 8 },
];

export function gradeLabelToNum(label: string): number {
  const found = CLUB_GRADE_OPTIONS.find((g) => g.label === label);
  if (found) return found.num;
  const m = label.match(/(\d+)/);
  return m ? Number(m[1]) : 5;
}

/** 대덕밸리 동호회 기본 테스트 회원 명단 (기존 names.json 기반, 자체 부수 포함) */
export const DEFAULT_DAEDEOK_MEMBERS: ClubMember[] = [
  { id: 'dv-1', name: '박만영', grade: '3부', gradeNum: 3, active: true },
  { id: 'dv-2', name: '이정우', grade: '2부', gradeNum: 2, active: true },
  { id: 'dv-3', name: '김경태', grade: '2부', gradeNum: 2, active: true },
  { id: 'dv-4', name: '박병재', grade: '3부', gradeNum: 3, active: true },
  { id: 'dv-5', name: '안성대', grade: '3부', gradeNum: 3, active: true },
  { id: 'dv-6', name: '유호성', grade: '3부', gradeNum: 3, active: true },
  { id: 'dv-7', name: '조복연', grade: '4부', gradeNum: 4, active: true },
  { id: 'dv-8', name: '강희철', grade: '4부', gradeNum: 4, active: true },
  { id: 'dv-9', name: '김미경', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-10', name: '김성호', grade: '4부', gradeNum: 4, active: true },
  { id: 'dv-11', name: '김세중', grade: '4부', gradeNum: 4, active: true },
  { id: 'dv-12', name: '김순동', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-13', name: '김형찬', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-14', name: '김홍석', grade: '4부', gradeNum: 4, active: true },
  { id: 'dv-15', name: '류계열', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-16', name: '박덕례', grade: '6부', gradeNum: 6, active: true },
  { id: 'dv-17', name: '박혜란', grade: '6부', gradeNum: 6, active: true },
  { id: 'dv-18', name: '백낙천', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-19', name: '서상국', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-20', name: '송광용', grade: '4부', gradeNum: 4, active: true },
  { id: 'dv-21', name: '김종탁', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-22', name: '오장진', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-23', name: '윤교찬', grade: '6부', gradeNum: 6, active: true },
  { id: 'dv-24', name: '이교탁', grade: '6부', gradeNum: 6, active: true },
  { id: 'dv-25', name: '이영숙', grade: '6부', gradeNum: 6, active: true },
  { id: 'dv-26', name: '임규호', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-27', name: '정경자', grade: '6부', gradeNum: 6, active: true },
  { id: 'dv-28', name: '정선철', grade: '4부', gradeNum: 4, active: true },
  { id: 'dv-29', name: '조상배', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-30', name: '최매완', grade: '6부', gradeNum: 6, active: true },
  { id: 'dv-31', name: '박현신', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-32', name: '홍순관', grade: '5부', gradeNum: 5, active: true },
  { id: 'dv-33', name: '홍현숙', grade: '6부', gradeNum: 6, active: false },
  { id: 'dv-34', name: '박승기', grade: '5부', gradeNum: 5, active: false },
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 동호회 자체 부수 균등(포트+스네이크) 또는 완전 랜덤 조편성
 * - 기존 index.html의 buildBalancedAssignments() 규칙을 TypeScript로 깔끔하게 이식!
 */
export function buildBalancedClubGroups(
  attendees: ClubMember[],
  groupCount: number,
  clubName: string,
  mode: 'balanced' | 'random' = 'balanced'
): RawGroup[] {
  const G = Math.max(1, Math.min(groupCount, attendees.length));
  const groups: RawGroup[] = Array.from({ length: G }, (_, i) => ({
    groupNo: i + 1,
    entries: [],
  }));

  let ordered: ClubMember[];
  if (mode === 'random') {
    ordered = shuffle(attendees);
  } else {
    // 부수 오름차순(선수부->1부->7부) 정렬하되, 같은 부수 내에서는 완전 랜덤 셔플
    const byGrade = new Map<number, ClubMember[]>();
    attendees.forEach((m) => {
      const list = byGrade.get(m.gradeNum) || [];
      list.push(m);
      byGrade.set(m.gradeNum, list);
    });
    const sortedGrades = Array.from(byGrade.keys()).sort((a, b) => a - b);
    ordered = [];
    sortedGrades.forEach((g) => ordered.push(...shuffle(byGrade.get(g)!)));
  }

  // 조 순서 랜덤화 + 지그재그(스네이크) 배정 -> 각 조의 실력 균형 극대화!
  const baseOrder = shuffle(Array.from({ length: G }, (_, i) => i));
  const totalRounds = Math.ceil(ordered.length / G);

  for (let r = 0; r < totalRounds; r++) {
    const slice = ordered.slice(r * G, (r + 1) * G);
    const groupOrder = r % 2 === 0 ? baseOrder : [...baseOrder].reverse();
    slice.forEach((m, idx) => {
      const targetGroup = groups[groupOrder[idx]];
      const entry: RawEntry = {
        id: m.id,
        name: m.name,
        club: clubName,
        grade: m.grade,
      };
      targetGroup.entries.push(entry);
    });
  }

  // 각 조 내부도 부수 오름차순으로 정돈
  groups.forEach((g) => {
    g.entries.sort((a, b) => gradeLabelToNum(a.grade) - gradeLabelToNum(b.grade));
  });

  return groups;
}

/**
 * 월례대회 전용: 비슷한 부수끼리 묶는 실력별(상위조~하위조) 자동 편성
 * - 1조: 최상위 부수, 2조: 중상위 부수, ... N조: 하위 부수 (같은 부수 내 랜덤 셔플)
 */
export function buildMonthlyLevelGroups(
  attendees: ClubMember[],
  groupCount: number,
  clubName: string
): RawGroup[] {
  const G = Math.max(1, Math.min(groupCount, attendees.length));
  const byGrade = new Map<number, ClubMember[]>();
  attendees.forEach((m) => {
    const list = byGrade.get(m.gradeNum) || [];
    list.push(m);
    byGrade.set(m.gradeNum, list);
  });
  const sortedGrades = Array.from(byGrade.keys()).sort((a, b) => a - b);
  const ordered: ClubMember[] = [];
  sortedGrades.forEach((g) => ordered.push(...shuffle(byGrade.get(g)!)));

  const baseSize = Math.floor(ordered.length / G);
  const remainder = ordered.length % G;

  const groups: RawGroup[] = [];
  let cursor = 0;
  for (let i = 0; i < G; i++) {
    const size = baseSize + (i < remainder ? 1 : 0);
    const slice = ordered.slice(cursor, cursor + size);
    cursor += size;
    groups.push({
      groupNo: i + 1,
      entries: slice.map((m) => ({
        id: m.id,
        name: m.name,
        club: clubName,
        grade: m.grade,
      })),
    });
  }
  return groups;
}

function getRoundName(matchCount: number): string {
  if (matchCount === 1) return '결승';
  if (matchCount === 2) return '4강';
  if (matchCount === 4) return '8강';
  return `${matchCount * 2}강`;
}

/**
 * 상위부 또는 하위부 엔트리(내부 순위별 그룹)로부터 ITTF 표준 시드 기반 토너먼트 트리 생성
 * - 내부 1위(상위부: 각 조 1위 / 하위부: 각 조 최상위)는 1..G번 시드로 배정 (BYE 우선 수혜)
 * - 내부 2위는 반드시 자기 조 1위와 반대편 반구(Top <-> Bottom Half)에 배치 -> 결승 전 재대결 0%!
 * - 내부 3위 이상(5~7인조)도 같은 1회전·2회전·같은 반구 충돌이 최소인 슬롯에 자동 배치
 * - BYE vs BYE 0% + 결승 공동우승 지원
 */
function buildBracketFromRankedMap(
  byRank: Map<number, BracketSlot[]>,
  bracketScores: Record<string, GroupMatchScore>,
  idPrefix: string
): {
  bracketSize: number;
  rounds: BracketRound[];
  champion: BracketSlot | null;
  coChampions?: BracketSlot[];
  totalCount: number;
} {
  const rankKeys = Array.from(byRank.keys()).sort((a, b) => a - b);
  const allSlots: BracketSlot[] = [];
  rankKeys.forEach((rk) => allSlots.push(...(byRank.get(rk) || [])));

  const Q = allSlots.length;
  if (Q < 2) {
    return { bracketSize: 2, rounds: [], champion: allSlots[0] || null, totalCount: Q };
  }

  let B = 2;
  while (B < Q) B *= 2;
  const totalRounds = Math.log2(B);
  const seedPositions = generateStandardSeedPositions(B);
  const halfB = B / 2;

  // seedNum(1..Q) -> 실제 슬롯 인덱스(0..B-1) 역매핑
  const slotIdxBySeed = new Map<number, number>();
  seedPositions.forEach((seedNum, slotIdx) => slotIdxBySeed.set(seedNum, slotIdx));

  const slots: BracketSlot[] = Array.from({ length: B }, () => ({
    label: 'BYE',
    isBye: true,
    entry: null,
  }));

  // 1) 내부 1위 (각 조 최상위): 시드 1..G1 그대로 배치 + 어느 Half에 들어갔는지 기록
  const rank1 = byRank.get(rankKeys[0]) || [];
  const rank1HalfByGroup = new Map<number, 'top' | 'bottom'>();
  let seedCursor = 1;

  rank1.forEach((slot) => {
    const sIdx = slotIdxBySeed.get(seedCursor)!;
    slots[sIdx] = slot;
    if (slot.groupNo !== undefined) {
      rank1HalfByGroup.set(slot.groupNo, sIdx < halfB ? 'top' : 'bottom');
    }
    seedCursor++;
  });

  // 2) 내부 2위: 자기 조 1위와 반대편 반구(Top <-> Bottom Half)에 100% 분리 배치!
  if (rankKeys.length >= 2) {
    const rank2 = byRank.get(rankKeys[1]) || [];
    const r2SeedIndices: number[] = [];
    for (let k = 0; k < rank2.length; k++) {
      r2SeedIndices.push(slotIdxBySeed.get(seedCursor + k)!);
    }
    seedCursor += rank2.length;

    const topTargets = r2SeedIndices.filter((idx) => idx < halfB);
    const botTargets = r2SeedIndices.filter((idx) => idx >= halfB);

    // Bottom에 1위가 있는 조의 2위는 Top으로, Top에 1위가 있는 조의 2위는 Bottom으로!
    const wantTop = rank2.filter(
      (s) => s.groupNo !== undefined && rank1HalfByGroup.get(s.groupNo) === 'bottom'
    );
    const wantBot = rank2.filter(
      (s) => s.groupNo !== undefined && rank1HalfByGroup.get(s.groupNo) === 'top'
    );
    const placedIds = new Set<BracketSlot>();

    // 반대편 반구 내에서도 1회전 상대와 다른 조가 되도록 역순 매칭
    const pickBestSlot = (candidateIndices: number[], groupNo: number | undefined): number => {
      let bestIdx = candidateIndices[0];
      let bestPenalty = Infinity;
      for (const idx of candidateIndices) {
        let penalty = 0;
        const pairStart = Math.floor(idx / 2) * 2;
        const quadStart = Math.floor(idx / 4) * 4;
        for (let p = pairStart; p < pairStart + 2; p++) {
          if (groupNo !== undefined && slots[p].groupNo === groupNo) penalty += 1000;
        }
        for (let q = quadStart; q < Math.min(B, quadStart + 4); q++) {
          if (groupNo !== undefined && slots[q].groupNo === groupNo) penalty += 100;
        }
        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestIdx = idx;
        }
      }
      return bestIdx;
    };

    const freeTop = [...topTargets];
    const freeBot = [...botTargets];

    wantTop.forEach((slot) => {
      if (freeTop.length === 0) return;
      const chosen = pickBestSlot(freeTop, slot.groupNo);
      slots[chosen] = slot;
      freeTop.splice(freeTop.indexOf(chosen), 1);
      placedIds.add(slot);
    });

    wantBot.forEach((slot) => {
      if (freeBot.length === 0) return;
      const chosen = pickBestSlot(freeBot, slot.groupNo);
      slots[chosen] = slot;
      freeBot.splice(freeBot.indexOf(chosen), 1);
      placedIds.add(slot);
    });

    const leftoverSlots = rank2.filter((s) => !placedIds.has(s));
    const freeAll = [...freeTop, ...freeBot];
    leftoverSlots.forEach((slot) => {
      if (freeAll.length === 0) return;
      const chosen = pickBestSlot(freeAll, slot.groupNo);
      slots[chosen] = slot;
      freeAll.splice(freeAll.indexOf(chosen), 1);
    });
  }

  // 3) 내부 3위 이상 (5인조·6인조 등에서 3번째 이상 진출자): 같은 조 충돌 최소 자리에 배치
  for (let rki = 2; rki < rankKeys.length; rki++) {
    const groupRankSlots = byRank.get(rankKeys[rki]) || [];
    const freeIndices: number[] = [];
    for (let k = 0; k < groupRankSlots.length; k++) {
      freeIndices.push(slotIdxBySeed.get(seedCursor + k)!);
    }
    seedCursor += groupRankSlots.length;

    groupRankSlots.forEach((slot) => {
      if (freeIndices.length === 0) return;
      let bestIdx = freeIndices[0];
      let bestPenalty = Infinity;
      for (const idx of freeIndices) {
        let penalty = 0;
        const gno = slot.groupNo;
        if (gno !== undefined) {
          const pairStart = Math.floor(idx / 2) * 2;
          const quadStart = Math.floor(idx / 4) * 4;
          const halfStart = idx < halfB ? 0 : halfB;
          for (let p = pairStart; p < pairStart + 2; p++) {
            if (slots[p].groupNo === gno) penalty += 1000;
          }
          for (let q = quadStart; q < Math.min(B, quadStart + 4); q++) {
            if (slots[q].groupNo === gno) penalty += 100;
          }
          for (let h = halfStart; h < halfStart + halfB; h++) {
            if (slots[h].groupNo === gno) penalty += 10;
          }
        }
        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestIdx = idx;
        }
      }
      slots[bestIdx] = slot;
      freeIndices.splice(freeIndices.indexOf(bestIdx), 1);
    });
  }

  const rounds: BracketRound[] = [];
  let prevWinners: BracketSlot[] = [];

  for (let r = 0; r < totalRounds; r++) {
    const matchCount = B / Math.pow(2, r + 1);
    const roundName = getRoundName(matchCount);
    const roundMatches: BracketMatch[] = [];
    const curWinners: BracketSlot[] = [];

    for (let m = 0; m < matchCount; m++) {
      const matchId = `${idPrefix}R${r + 1}-${m + 1}`;
      const slot1: BracketSlot =
        r === 0
          ? slots[m * 2]
          : prevWinners[m * 2] || {
              label: `${getRoundName(matchCount * 2)} ${m * 2 + 1}승자`,
              isBye: false,
              entry: null,
            };
      const slot2: BracketSlot =
        r === 0
          ? slots[m * 2 + 1]
          : prevWinners[m * 2 + 1] || {
              label: `${getRoundName(matchCount * 2)} ${m * 2 + 2}승자`,
              isBye: false,
              entry: null,
            };

      let winner: BracketSlot | undefined;
      const sc = bracketScores[matchId];
      const isFinal = r === totalRounds - 1;
      const isCoChampion = Boolean(
        isFinal && sc && isCoChampionScore(sc) && slot1.entry && slot2.entry
      );

      if (slot1.isBye && !slot2.isBye) winner = slot2;
      else if (slot2.isBye && !slot1.isBye) winner = slot1;
      else if (isCoChampion) winner = slot1;
      else if (sc && slot1.entry && slot2.entry) winner = sc.s1 >= sc.s2 ? slot1 : slot2;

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
        winner || { label: `${roundName} ${m + 1}승자`, isBye: false, entry: null }
      );
    }

    rounds.push({ roundName, matches: roundMatches });
    prevWinners = curWinners;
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
    totalCount: Q,
  };
}

/**
 * 동호회 예선 조별리그 결과 -> 상위부 본선 + 하위부 본선 자동 분리 생성!
 * - 각 조의 상위 Math.round(n / 2)명 -> 상위부 본선
 * - 나머지 하위 인원 -> 하위부 본선
 * - ITTF 반대편 반구 배치: 같은 조 1위와 2위는 결승전 전까지 절대 만나지 않도록 반대 Half에 배치!
 */
export function buildClubUpperLowerBrackets(
  groups: RawGroup[],
  groupScores: Record<string, GroupMatchScore>,
  upperBracketScores: Record<string, GroupMatchScore>,
  lowerBracketScores: Record<string, GroupMatchScore>,
  manualRanksByGroup?: Record<number, Record<string, number>>
) {
  const upperByRank = new Map<number, BracketSlot[]>();
  const lowerByRank = new Map<number, BracketSlot[]>();

  groups.forEach((g) => {
    const n = g.entries.length;
    const upperCut = Math.round(n / 2); // 3명->2명, 4명->2명, 5명->3명, 6명->3명
    const { standings, isComplete } = computeGroupStandings(
      g,
      groupScores,
      upperCut,
      manualRanksByGroup?.[g.groupNo]
    );

    for (let idx = 0; idx < n; idx++) {
      const rank = idx + 1;
      const entry = isComplete ? standings[idx]?.entry || null : null;
      const slot: BracketSlot = {
        label: `${g.groupNo}조 ${rank}위`,
        isBye: false,
        entry,
        groupNo: g.groupNo,
        groupRank: rank <= 2 ? (rank as 1 | 2) : undefined,
      };

      if (idx < upperCut) {
        const internalRank = idx + 1;
        const arr = upperByRank.get(internalRank) || [];
        arr.push(slot);
        upperByRank.set(internalRank, arr);
      } else {
        const internalRank = idx - upperCut + 1;
        const arr = lowerByRank.get(internalRank) || [];
        arr.push(slot);
        lowerByRank.set(internalRank, arr);
      }
    }
  });

  const upper = buildBracketFromRankedMap(upperByRank, upperBracketScores, 'U-');
  const lower = buildBracketFromRankedMap(lowerByRank, lowerBracketScores, 'L-');

  return {
    upper,
    lower,
    upperCount: upper.totalCount,
    lowerCount: lower.totalCount,
  };
}

/**
 * 리그전표 수정(선수 조 이동 · 제외 · 추가) 후 기존 입력된 예선 점수를 안전하게 재매핑
 * - 조를 이동/제외된 선수의 경기 기록만 자동 삭제
 * - 같은 조에 그대로 남아 있는 나머지 선수들 간의 경기 점수는 인덱스 변경·순서 변경과 무관하게 100% 보존!
 */
export function remapGroupScoresAfterRosterChange(
  oldGroups: RawGroup[],
  newGroups: RawGroup[],
  oldScores: Record<string, GroupMatchScore>
): Record<string, GroupMatchScore> {
  // 1. 기존 조별 (entryId1, entryId2) -> 점수 맵 구성 (방향 포함)
  const savedByGroup = new Map<number, Map<string, GroupMatchScore>>();
  oldGroups.forEach((g) => {
    const pairMap = new Map<string, GroupMatchScore>();
    const n = g.entries.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const sc = oldScores[`${g.groupNo}:${i}-${j}`];
        if (!sc) continue;
        const id1 = g.entries[i].id;
        const id2 = g.entries[j].id;
        pairMap.set(`${id1}|||${id2}`, sc);
        pairMap.set(`${id2}|||${id1}`, { s1: sc.s2, s2: sc.s1 });
      }
    }
    savedByGroup.set(g.groupNo, pairMap);
  });

  // 2. 새 조 구성의 인덱스에 맞춰 점수 복원
  const nextScores: Record<string, GroupMatchScore> = {};
  newGroups.forEach((g) => {
    const pairMap = savedByGroup.get(g.groupNo);
    if (!pairMap) return;
    const n = g.entries.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const sc = pairMap.get(`${g.entries[i].id}|||${g.entries[j].id}`);
        if (sc) {
          nextScores[`${g.groupNo}:${i}-${j}`] = sc;
        }
      }
    }
  });

  return nextScores;
}

/** 동호회 리그를 기존 v2 공용 대시보드/인쇄/DB 포맷(DaejeonTournamentDataset)으로 변환 */
export function clubLeagueToDataset(
  clubName: string,
  leagueTitle: string,
  matchDate: string,
  groups: RawGroup[]
): DaejeonTournamentDataset {
  return {
    tournamentTitle: `${clubName} · ${leagueTitle}`,
    matchDate,
    location: clubName,
    divisions: [
      {
        id: 'club-main',
        eventType: 'singles',
        gender: '남',
        title: `${leagueTitle} (${groups.reduce((s, g) => s + g.entries.length, 0)}명)`,
        defaultGrade: '',
        groups,
      },
    ],
  };
}
