// v2/app/src/core/tournamentEngine.ts
// 오픈대회/시대회 전용: 예선 3인(팀) 1조 풀리그(상위 2명 본선 진출) → 본선 토너먼트 자동 배치 엔진

export interface RosterMember {
  name: string;
  grade: string;
}

export interface RawEntry {
  id: string;
  name: string;
  club: string;
  grade: string;
  roster?: RosterMember[];
}

export interface RawGroup {
  groupNo: number;
  entries: RawEntry[];
}

export interface RawDivision {
  id: string;
  eventType: 'singles' | 'team';
  gender: '남' | '여';
  title: string;
  defaultGrade: string;
  groups: RawGroup[];
}

export interface DaejeonTournamentDataset {
  tournamentTitle: string;
  matchDate: string;
  location: string;
  divisions: RawDivision[];
}

export interface GroupMatchScore {
  s1: number; // entry1 세트 승수
  s2: number; // entry2 세트 승수
}

export interface GroupStanding {
  entry: RawEntry;
  played: number;
  wins: number;
  losses: number;
  setsWon: number;
  setsLost: number;
  setDiff: number;
  rank: number | null; // 1, 2, 3... (모든 경기 완료 시 확정)
  qualified: boolean;  // 상위 2명(1위, 2위) 본선 진출 여부
}

export interface GroupMatchPair {
  matchKey: string; // `${groupNo}:${idx1}-${idx2}`
  e1: RawEntry;
  e2: RawEntry;
}

export function getGroupMatchPairs(group: RawGroup): GroupMatchPair[] {
  const pairs: GroupMatchPair[] = [];
  const n = group.entries.length;
  // 3명 조 표준 경기 순서: 1-2, 2-3, 1-3 (연속 경기 최소화)
  if (n === 3) {
    const order: [number, number][] = [
      [0, 1],
      [1, 2],
      [0, 2],
    ];
    order.forEach(([i, j]) => {
      pairs.push({
        matchKey: `${group.groupNo}:${i}-${j}`,
        e1: group.entries[i],
        e2: group.entries[j],
      });
    });
    return pairs;
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      pairs.push({
        matchKey: `${group.groupNo}:${i}-${j}`,
        e1: group.entries[i],
        e2: group.entries[j],
      });
    }
  }
  return pairs;
}

export function computeGroupStandings(
  group: RawGroup,
  scores: Record<string, GroupMatchScore>
): { standings: GroupStanding[]; completedCount: number; totalMatches: number; isComplete: boolean } {
  const pairs = getGroupMatchPairs(group);
  const map = new Map<string, GroupStanding>();

  group.entries.forEach((entry) => {
    map.set(entry.id, {
      entry,
      played: 0,
      wins: 0,
      losses: 0,
      setsWon: 0,
      setsLost: 0,
      setDiff: 0,
      rank: null,
      qualified: false,
    });
  });

  // 2자 동률 승자승 조회용
  const h2h = new Map<string, number>();
  let completedCount = 0;

  pairs.forEach((p) => {
    const sc = scores[p.matchKey];
    if (!sc) return;
    completedCount++;
    const st1 = map.get(p.e1.id)!;
    const st2 = map.get(p.e2.id)!;
    st1.played++;
    st2.played++;
    st1.setsWon += sc.s1;
    st1.setsLost += sc.s2;
    st2.setsWon += sc.s2;
    st2.setsLost += sc.s1;
    if (sc.s1 > sc.s2) {
      st1.wins++;
      st2.losses++;
      h2h.set(`${p.e1.id}__${p.e2.id}`, 1);
      h2h.set(`${p.e2.id}__${p.e1.id}`, -1);
    } else if (sc.s2 > sc.s1) {
      st2.wins++;
      st1.losses++;
      h2h.set(`${p.e1.id}__${p.e2.id}`, -1);
      h2h.set(`${p.e2.id}__${p.e1.id}`, 1);
    }
  });

  const list = Array.from(map.values()).map((st) => ({
    ...st,
    setDiff: st.setsWon - st.setsLost,
  }));

  const isComplete = pairs.length > 0 && completedCount === pairs.length;

  // 정렬: 승수 → (2자 동률이면 승자승) → 세트 득실 → 다득점
  list.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    // 승수가 같은 선수 수 체크
    const tiedCount = list.filter((x) => x.wins === a.wins).length;
    if (tiedCount === 2) {
      const direct = h2h.get(`${a.entry.id}__${b.entry.id}`);
      if (direct) return -direct;
    }
    if (b.setDiff !== a.setDiff) return b.setDiff - a.setDiff;
    if (b.setsWon !== a.setsWon) return b.setsWon - a.setsWon;
    return a.entry.name.localeCompare(b.entry.name, 'ko');
  });

  if (completedCount > 0) {
    list.forEach((st, idx) => {
      st.rank = idx + 1;
      // 각 조 상위 2명(1위, 2위) 본선 진출!
      st.qualified = isComplete && idx < 2;
    });
  }

  return { standings: list, completedCount, totalMatches: pairs.length, isComplete };
}

// -----------------------------------------------------------------------------
// 본선 토너먼트 자동 배치 엔진 (각 조 1위/2위 -> 2^k 강, 1위 시드 BYE 우선 + 같은 조 반대편 배치)
// -----------------------------------------------------------------------------
export interface BracketSlot {
  label: string;          // 예: '1조 1위', '7조 2위', 'BYE'
  isBye: boolean;
  entry: RawEntry | null; // 예선 완료 시 실제 선수 객체, 미확정 시 null
  groupNo?: number;
  groupRank?: 1 | 2;
}

export interface BracketMatch {
  matchId: string;        // 예: 'R1-1', 'R2-1'
  roundIndex: number;     // 0 = 첫 라운드 (32강 등)
  roundName: string;      // '32강', '16강', '8강', '4강', '결승'
  matchNo: number;
  slot1: BracketSlot;
  slot2: BracketSlot;
  score?: GroupMatchScore;
  winner?: BracketSlot;
}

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

export function buildMainBracket(
  division: RawDivision,
  groupScores: Record<string, GroupMatchScore>,
  bracketScores: Record<string, GroupMatchScore>
): { bracketSize: number; rounds: { roundName: string; matches: BracketMatch[] }[]; champion: BracketSlot | null } {
  const G = division.groups.length;
  const qualifiersCount = G * 2;
  let B = 2;
  while (B < qualifiersCount) B *= 2;
  const totalRounds = Math.log2(B);

  // 각 조 1위, 2위 추출
  const winners1: BracketSlot[] = [];
  const runners2: BracketSlot[] = [];

  division.groups.forEach((g) => {
    const { standings, isComplete } = computeGroupStandings(g, groupScores);
    const first = isComplete && standings[0] ? standings[0].entry : null;
    const second = isComplete && standings[1] ? standings[1].entry : null;
    winners1.push({
      label: `${g.groupNo}조 1위`,
      isBye: false,
      entry: first,
      groupNo: g.groupNo,
      groupRank: 1,
    });
    runners2.push({
      label: `${g.groupNo}조 2위`,
      isBye: false,
      entry: second,
      groupNo: g.groupNo,
      groupRank: 2,
    });
  });

  // 같은 조 1위와 2위가 결승 전까지 만나지 않도록 2위 배열을 절반 회전(반대편 브래킷 배치)
  const half = Math.ceil(runners2.length / 2);
  const rotatedRunners = [...runners2.slice(half), ...runners2.slice(0, half)];

  // 1라운드 매치 (B / 2 경기)에 BYE를 상·하단 브래킷에 균등 분산 배치 (BYE vs BYE 절대 발생 금지!)
  // 그리고 조 1위 시드에게 BYE를 우선 배정!
  const r1MatchCount = B / 2;
  const byeCount = B - qualifiersCount;
  const slots: BracketSlot[] = new Array(B).fill(null);

  const byeMatchFlags: boolean[] = Array.from({ length: r1MatchCount }, (_, m) => {
    return Math.floor(((m + 1) * byeCount) / r1MatchCount) > Math.floor((m * byeCount) / r1MatchCount);
  });

  // BYE 매치 목록과 일반 매치 목록 분리 -> 1위 시드를 BYE 매치에 우선 배치
  const byeMatchIndices: number[] = [];
  const normalMatchIndices: number[] = [];
  byeMatchFlags.forEach((isBye, m) => {
    if (isBye) byeMatchIndices.push(m);
    else normalMatchIndices.push(m);
  });

  const orderedMatchesForSeeds = [...byeMatchIndices, ...normalMatchIndices];
  let wIdx = 0;
  let rIdx = 0;

  for (const m of orderedMatchesForSeeds) {
    const isByeMatch = byeMatchFlags[m];
    const seed = wIdx < winners1.length ? winners1[wIdx++] : null;
    if (isByeMatch) {
      // BYE 매치: 1위 시드 우선, 1위가 모두 소진되었으면 2위 배치 (항상 1명 vs BYE)
      const player = seed || rotatedRunners[rIdx++];
      slots[m * 2] = player || { label: 'BYE', isBye: true, entry: null };
      slots[m * 2 + 1] = { label: 'BYE', isBye: true, entry: null };
    } else {
      // 일반 매치: 1위 시드가 남았으면 1위 vs 2위, 아니면 2위 vs 2위
      slots[m * 2] = seed || rotatedRunners[rIdx++] || { label: 'BYE', isBye: true, entry: null };
      slots[m * 2 + 1] = rotatedRunners[rIdx++] || { label: 'BYE', isBye: true, entry: null };
    }
  }

  // 라운드별 매치 조립 + BYE 자동 진출 + 입력된 본선 스코어 반영
  const rounds: { roundName: string; matches: BracketMatch[] }[] = [];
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
          : prevRoundWinners[m * 2] || { label: `${getRoundName(matchCount * 2)} ${m * 2 + 1}승자`, isBye: false, entry: null };
      const slot2: BracketSlot =
        r === 0
          ? slots[m * 2 + 1]
          : prevRoundWinners[m * 2 + 1] || { label: `${getRoundName(matchCount * 2)} ${m * 2 + 2}승자`, isBye: false, entry: null };

      let winner: BracketSlot | undefined;
      const sc = bracketScores[matchId];

      if (slot1.isBye && !slot2.isBye) {
        winner = slot2;
      } else if (slot2.isBye && !slot1.isBye) {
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
  };
}

const RANDOM_SCORES: GroupMatchScore[] = [
  { s1: 3, s2: 0 },
  { s1: 3, s2: 1 },
  { s1: 3, s2: 2 },
  { s1: 0, s2: 3 },
  { s1: 1, s2: 3 },
  { s1: 2, s2: 3 },
];

function pickRandomScore(): GroupMatchScore {
  return RANDOM_SCORES[Math.floor(Math.random() * RANDOM_SCORES.length)];
}

export function simulateRandomGroupScores(division: RawDivision): Record<string, GroupMatchScore> {
  const scores: Record<string, GroupMatchScore> = {};
  division.groups.forEach((g) => {
    getGroupMatchPairs(g).forEach((p) => {
      scores[p.matchKey] = pickRandomScore();
    });
  });
  return scores;
}

export function simulateRandomBracketScores(
  division: RawDivision,
  groupScores: Record<string, GroupMatchScore>
): Record<string, GroupMatchScore> {
  const bracketScores: Record<string, GroupMatchScore> = {};
  // 라운드별로 순차 계산하면서 결승 우승자까지 전체 랜덤 채우기
  const initial = buildMainBracket(division, groupScores, bracketScores);
  const totalRounds = initial.rounds.length;

  for (let r = 0; r < totalRounds; r++) {
    const snap = buildMainBracket(division, groupScores, bracketScores);
    const round = snap.rounds[r];
    if (!round) continue;
    for (const m of round.matches) {
      if (!m.slot1.isBye && !m.slot2.isBye && m.slot1.entry && m.slot2.entry) {
        bracketScores[m.matchId] = pickRandomScore();
      }
    }
  }
  return bracketScores;
}
