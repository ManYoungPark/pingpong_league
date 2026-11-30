// v2/app/src/core/engine/groupLeague.ts
// 조별 풀리그(3인~N인) 경기 순서 생성 및 순위·진출 판정 순수 함수 모듈
// 오픈대회(상위 2명 진출) 및 동호회 리그(상위 절반 진출 등) 공용

import type { GroupMatchPair, GroupMatchScore, GroupStanding, RawGroup } from './types';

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

/**
 * 조별 순위 계산 (승수 -> 2자 동률 승자승 -> 세트 득실 -> 득세트 -> 이름순)
 * @param qualifyTopN 본선 진출 인원 (기본 2명 — 동호회 상/하위 분할 시 Math.round(n/2) 등으로 전달)
 */
export function computeGroupStandings(
  group: RawGroup,
  scores: Record<string, GroupMatchScore>,
  qualifyTopN = 2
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
      h2h.set(`${p.e2.id}__${p.e1.id}`, 1);
      h2h.set(`${p.e1.id}__${p.e2.id}`, -1);
    }
  });

  const list = Array.from(map.values()).map((st) => ({
    ...st,
    setDiff: st.setsWon - st.setsLost,
  }));

  const isComplete = pairs.length > 0 && completedCount === pairs.length;

  list.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    const sameWinCount = list.filter((x) => x.wins === a.wins).length;
    if (sameWinCount === 2) {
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
      st.qualified = isComplete && idx < qualifyTopN;
    });
  }

  return { standings: list, completedCount, totalMatches: pairs.length, isComplete };
}
