// v2/app/src/core/engine/groupLeague.ts
// 조별 풀리그(3인~N인) 경기 순서 생성 및 순위·동률(타이브레이크)·진출 판정 순수 함수 모듈
// 오픈대회(상위 2명 진출) 및 동호회 리그(상위 절반 진출 등) 공용
//
// [동률 판정 규칙 — 기존 대덕밸리 index.html computeRanking / resolveFinalRanks 100% 이식]
// 1) 전체 승수(wins) 내림차순
// 2) 동률 발생 시 동률자 소그룹끼리만 치른 전적으로 재귀 타이브레이크:
//    (1단계) H2H: 동률자 간 맞대결 승수 (승자승)
//    (2단계) DIFF: 동률자 간 세트득실 (득세트 - 실세트)
//    (3단계) SF: 동률자 간 다득점 (득세트)
//    * 각 단계에서 일부만 갈리고 남은 동률 서브그룹이 있으면 다시 (1단계) H2H부터 재귀 비교!
//    (4단계) TIE: 맞대결·세트득실·다득점까지 모두 동일하면 완전 동률(공동 N위) -> 수동 순위 지정 지원

import type {
  GroupMatchPair,
  GroupMatchScore,
  GroupStanding,
  GroupTieGroup,
  RawGroup,
  StandingExplanation,
  TieBreakMatchLog,
  TieBreakReason,
  TieBreakRoundLog,
  TieBreakTableRow,
} from './types';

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

export interface ComputeGroupStandingsResult {
  standings: GroupStanding[];
  completedCount: number;
  totalMatches: number;
  isComplete: boolean;
  tieGroups: GroupTieGroup[];
  hasUnresolvedTie: boolean;
}

/**
 * 조별 순위 계산 (기존 index.html 재귀 타이브레이크 + 판정 사유 + 수동 순위 확정 완벽 이식)
 * @param group 조 정보
 * @param scores 경기 점수 맵 (`${groupNo}:${i}-${j}` -> { s1, s2 })
 * @param qualifyTopN 본선 진출 인원 (기본 2명 — 동호회 상/하위 분할 시 Math.round(n/2) 전달)
 * @param manualRanks 완전 동률 시 수동 확정 순위 맵 (entryId -> rank)
 */
export function computeGroupStandings(
  group: RawGroup,
  scores: Record<string, GroupMatchScore>,
  qualifyTopN = 2,
  manualRanks?: Record<string, number>
): ComputeGroupStandingsResult {
  const pairs = getGroupMatchPairs(group);
  const entryById = new Map(group.entries.map((e) => [e.id, e]));

  interface BaseStats {
    entryId: string;
    name: string;
    played: number;
    wins: number;
    losses: number;
    setsWon: number;
    setsLost: number;
    setDiff: number;
    setRatio: number;
  }

  const base = new Map<string, BaseStats>();
  group.entries.forEach((entry) => {
    base.set(entry.id, {
      entryId: entry.id,
      name: entry.name,
      played: 0,
      wins: 0,
      losses: 0,
      setsWon: 0,
      setsLost: 0,
      setDiff: 0,
      setRatio: 0,
    });
  });

  // 두 선수 간 경기 결과 조회 맵 (`idA|||idB` where idA < idB)
  const pairScoreMap = new Map<
    string,
    { id1: string; id2: string; s1: number; s2: number }
  >();
  const makePairKey = (a: string, b: string) => (a < b ? `${a}|||${b}` : `${b}|||${a}`);

  let completedCount = 0;

  pairs.forEach((p) => {
    const sc = scores[p.matchKey];
    if (!sc) return;
    completedCount++;

    const st1 = base.get(p.e1.id)!;
    const st2 = base.get(p.e2.id)!;
    st1.played++;
    st2.played++;
    st1.setsWon += sc.s1;
    st1.setsLost += sc.s2;
    st2.setsWon += sc.s2;
    st2.setsLost += sc.s1;

    if (sc.s1 > sc.s2) {
      st1.wins++;
      st2.losses++;
    } else if (sc.s2 > sc.s1) {
      st2.wins++;
      st1.losses++;
    }

    const pk = makePairKey(p.e1.id, p.e2.id);
    if (p.e1.id < p.e2.id) {
      pairScoreMap.set(pk, { id1: p.e1.id, id2: p.e2.id, s1: sc.s1, s2: sc.s2 });
    } else {
      pairScoreMap.set(pk, { id1: p.e2.id, id2: p.e1.id, s1: sc.s2, s2: sc.s1 });
    }
  });

  const statsArr: BaseStats[] = Array.from(base.values()).map((s) => {
    const denom = s.setsWon + s.setsLost;
    return {
      ...s,
      setDiff: s.setsWon - s.setsLost,
      setRatio: denom === 0 ? 0 : s.setsWon / denom,
    };
  });

  const isComplete = pairs.length > 0 && completedCount === pairs.length;
  const anyPlayed = completedCount > 0;

  // 아직 경기 기록이 하나도 없으면 기본 순서대로 반환
  if (!anyPlayed) {
    const standings: GroupStanding[] = group.entries.map((entry) => ({
      entry,
      played: 0,
      wins: 0,
      losses: 0,
      setsWon: 0,
      setsLost: 0,
      setDiff: 0,
      rank: null,
      autoRank: null,
      qualified: false,
      tieReason: null,
      isTie: false,
      isManualRank: false,
      tieKey: null,
      tieMembers: null,
      tieBaseRank: null,
      rankLabel: '',
      explain: {
        entryId: entry.id,
        name: entry.name,
        recordText: '0승 0패',
        rank: null,
        badge: null,
        summary: '경기 기록 없음',
        decision: null,
        rounds: [],
      },
    }));
    return {
      standings,
      completedCount,
      totalMatches: pairs.length,
      isComplete,
      tieGroups: [],
      hasUnresolvedTie: false,
    };
  }

  const statsById = new Map(statsArr.map((s) => [s.entryId, s]));
  const nameOf = (id: string) => entryById.get(id)?.name ?? id;

  function getPairMatch(aId: string, bId: string): TieBreakMatchLog | null {
    const rec = pairScoreMap.get(makePairKey(aId, bId));
    if (!rec) return null;
    const aIsFirst = rec.id1 === aId;
    const aScore = aIsFirst ? rec.s1 : rec.s2;
    const bScore = aIsFirst ? rec.s2 : rec.s1;
    return {
      aId,
      bId,
      aName: nameOf(aId),
      bName: nameOf(bId),
      aScore,
      bScore,
      winnerId: aScore > bScore ? aId : bScore > aScore ? bId : null,
    };
  }

  function getSubgroupMetrics(groupIds: string[]) {
    const metrics = new Map<
      string,
      { h2h: number; subFor: number; subAgainst: number; subDiff: number }
    >();
    groupIds.forEach((id) =>
      metrics.set(id, { h2h: 0, subFor: 0, subAgainst: 0, subDiff: 0 })
    );

    const matches: TieBreakMatchLog[] = [];
    for (let i = 0; i < groupIds.length; i++) {
      for (let j = i + 1; j < groupIds.length; j++) {
        const ps = getPairMatch(groupIds[i], groupIds[j]);
        if (!ps) continue;
        matches.push(ps);

        const mA = metrics.get(ps.aId)!;
        const mB = metrics.get(ps.bId)!;
        mA.subFor += ps.aScore;
        mA.subAgainst += ps.bScore;
        mB.subFor += ps.bScore;
        mB.subAgainst += ps.aScore;

        if (ps.aScore > ps.bScore) mA.h2h += 1;
        else if (ps.bScore > ps.aScore) mB.h2h += 1;
      }
    }

    groupIds.forEach((id) => {
      const m = metrics.get(id)!;
      m.subDiff = m.subFor - m.subAgainst;
    });

    return { metrics, matches };
  }

  // 선수별 타이브레이크 단계 로그
  const roundsByPlayer = new Map<string, TieBreakRoundLog[]>();
  const reasonMap = new Map<string, TieBreakReason>();
  group.entries.forEach((e) => roundsByPlayer.set(e.id, []));

  function logRoundForGroup(
    groupIds: string[],
    pts: number,
    rule: TieBreakReason,
    table: TieBreakTableRow[],
    matches: TieBreakMatchLog[],
    note: string
  ) {
    const members = groupIds.map((id) => ({ id, name: nameOf(id) }));
    groupIds.forEach((id) => {
      roundsByPlayer.get(id)!.push({
        pts,
        members,
        rule,
        table,
        matches,
        note,
      });
    });
  }

  function buildSortedTableRows(
    groupIds: string[],
    metrics: Map<string, { h2h: number; subFor: number; subAgainst: number; subDiff: number }>
  ): TieBreakTableRow[] {
    return groupIds
      .map((id) => {
        const x = metrics.get(id)!;
        return {
          entryId: id,
          name: nameOf(id),
          h2h: x.h2h,
          subFor: x.subFor,
          subAgainst: x.subAgainst,
          subDiff: x.subDiff,
        };
      })
      .sort(
        (a, b) =>
          b.h2h - a.h2h ||
          b.subDiff - a.subDiff ||
          b.subFor - a.subFor ||
          a.name.localeCompare(b.name, 'ko')
      );
  }

  // ---------- 재귀 타이브레이크 (index.html resolveTie 100% 동일) ----------
  function resolveTie(groupIds: string[], pts: number): string[][] {
    if (groupIds.length <= 1) return [groupIds];

    const { metrics, matches } = getSubgroupMetrics(groupIds);
    const tableRows = buildSortedTableRows(groupIds, metrics);

    // (1) H2H: 동률자 간 맞대결 승수
    const bucketsH2H = new Map<number, string[]>();
    groupIds.forEach((id) => {
      const w = metrics.get(id)!.h2h;
      const arr = bucketsH2H.get(w) || [];
      arr.push(id);
      bucketsH2H.set(w, arr);
    });
    const h2hKeys = Array.from(bucketsH2H.keys()).sort((a, b) => b - a);

    if (h2hKeys.length > 1) {
      const h2hOrderStr = tableRows.map((r) => `${r.name}(${r.h2h}승)`).join(' > ');
      logRoundForGroup(
        groupIds,
        pts,
        'H2H',
        tableRows,
        matches,
        `동률자 간 맞대결 승수(승자승)로 분리: ${h2hOrderStr}`
      );
      groupIds.forEach((id) => reasonMap.set(id, reasonMap.get(id) || 'H2H'));

      const resolved: string[][] = [];
      for (const w of h2hKeys) {
        const bucket = bucketsH2H.get(w)!;
        if (bucket.length === 1) resolved.push(bucket);
        else resolveTie(bucket, pts).forEach((g) => resolved.push(g));
      }
      return resolved;
    }

    // (2) DIFF: 동률자 간 세트득실
    const tiedWins = h2hKeys[0] ?? 0;
    const bucketsDiff = new Map<number, string[]>();
    groupIds.forEach((id) => {
      const d = metrics.get(id)!.subDiff;
      const arr = bucketsDiff.get(d) || [];
      arr.push(id);
      bucketsDiff.set(d, arr);
    });
    const diffKeys = Array.from(bucketsDiff.keys()).sort((a, b) => b - a);

    if (diffKeys.length > 1) {
      const diffOrderStr = tableRows
        .map((r) => `${r.name}(${r.subDiff > 0 ? '+' : ''}${r.subDiff})`)
        .join(' > ');
      logRoundForGroup(
        groupIds,
        pts,
        'DIFF',
        tableRows,
        matches,
        `맞대결 승수 동일(각 ${tiedWins}승) → 동률자 간 세트득실(DIFF)로 순위 결정: ${diffOrderStr}`
      );
      groupIds.forEach((id) => reasonMap.set(id, reasonMap.get(id) || 'DIFF'));

      const resolved: string[][] = [];
      for (const d of diffKeys) {
        const bucket = bucketsDiff.get(d)!;
        if (bucket.length === 1) resolved.push(bucket);
        else resolveTie(bucket, pts).forEach((g) => resolved.push(g));
      }
      return resolved;
    }

    // (3) SF: 동률자 간 다득점(득세트)
    const tiedDiff = diffKeys[0] ?? 0;
    const bucketsFor = new Map<number, string[]>();
    groupIds.forEach((id) => {
      const f = metrics.get(id)!.subFor;
      const arr = bucketsFor.get(f) || [];
      arr.push(id);
      bucketsFor.set(f, arr);
    });
    const forKeys = Array.from(bucketsFor.keys()).sort((a, b) => b - a);

    if (forKeys.length > 1) {
      const sfOrderStr = tableRows.map((r) => `${r.name}(${r.subFor}득)`).join(' > ');
      logRoundForGroup(
        groupIds,
        pts,
        'SF',
        tableRows,
        matches,
        `맞대결(${tiedWins}승)·세트득실(${tiedDiff > 0 ? '+' : ''}${tiedDiff}) 동일 → 동률자 간 다득점(SF)으로 순위 결정: ${sfOrderStr}`
      );
      groupIds.forEach((id) => reasonMap.set(id, reasonMap.get(id) || 'SF'));

      const resolved: string[][] = [];
      for (const f of forKeys) {
        const bucket = bucketsFor.get(f)!;
        if (bucket.length === 1) resolved.push(bucket);
        else resolveTie(bucket, pts).forEach((g) => resolved.push(g));
      }
      return resolved;
    }

    // (4) TIE: 맞대결 승수·세트득실·다득점까지 모두 동일한 완전 동률
    const tiedFor = forKeys[0] ?? 0;
    logRoundForGroup(
      groupIds,
      pts,
      'TIE',
      tableRows,
      matches,
      `맞대결(${tiedWins}승)·세트득실(${tiedDiff > 0 ? '+' : ''}${tiedDiff})·다득점(${tiedFor}득) 모두 동일 → 완전 동률`
    );
    const sorted = [...groupIds].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ko'));
    sorted.forEach((id) => reasonMap.set(id, 'TIE'));
    return [sorted];
  }

  // ---------- 전체 승수별 블록 생성 ----------
  statsArr.sort(
    (x, y) => y.wins - x.wins || x.name.localeCompare(y.name, 'ko')
  );

  const blocks: { members: string[]; type: 'single' | 'tie' }[] = [];
  let idx = 0;
  while (idx < statsArr.length) {
    const pts = statsArr[idx].wins;
    const samePtsIds: string[] = [];
    while (idx < statsArr.length && statsArr[idx].wins === pts) {
      samePtsIds.push(statsArr[idx].entryId);
      idx++;
    }

    if (samePtsIds.length === 1) {
      blocks.push({ members: [samePtsIds[0]], type: 'single' });
    } else {
      const resolvedGroups = resolveTie(samePtsIds, pts);
      for (const g of resolvedGroups) {
        blocks.push({ members: g, type: g.length === 1 ? 'single' : 'tie' });
      }
    }
  }

  // ---------- 자동 순위 & 동률 그룹 구성 ----------
  interface AutoRow {
    entryId: string;
    autoRank: number;
    autoReason: TieBreakReason | null;
    tieKey: string | null;
    tieMembers: { id: string; name: string }[] | null;
    tieBaseRank: number | null;
  }

  const autoById = new Map<string, AutoRow>();
  const tieGroups: GroupTieGroup[] = [];
  let cursorRank = 1;

  for (const b of blocks) {
    if (b.members.length === 1) {
      const id = b.members[0];
      autoById.set(id, {
        entryId: id,
        autoRank: cursorRank,
        autoReason: reasonMap.get(id) || null,
        tieKey: null,
        tieMembers: null,
        tieBaseRank: null,
      });
      cursorRank += 1;
    } else {
      const baseRank = cursorRank;
      const pts = statsById.get(b.members[0])!.wins;
      const tieKey = `g${group.groupNo}|pts=${pts}|r=${baseRank}`;
      const memberObjs = b.members.map((id) => ({ id, name: nameOf(id) }));
      tieGroups.push({ tieKey, baseRank, members: memberObjs });

      for (const id of b.members) {
        autoById.set(id, {
          entryId: id,
          autoRank: baseRank,
          autoReason: 'TIE',
          tieKey,
          tieMembers: memberObjs,
          tieBaseRank: baseRank,
        });
      }
      cursorRank += b.members.length;
    }
  }

  // ---------- 선수별 판정 사유(explain) 생성 (index.html 100% 동일) ----------
  function buildExplain(entryId: string, finalRank: number): StandingExplanation {
    const s = statsById.get(entryId)!;
    const auto = autoById.get(entryId)!;
    const rounds = roundsByPlayer.get(entryId) || [];
    const recordText = `${s.wins}승 ${s.losses}패 (득실 ${s.setDiff >= 0 ? '+' : ''}${s.setDiff}, 세트득실률 ${(s.setRatio * 100).toFixed(1)}%)`;

    if (rounds.length === 0) {
      return {
        entryId,
        name: s.name,
        recordText,
        rank: finalRank,
        badge: auto.autoReason,
        summary: '단독 순위(동률 없음)',
        decision: null,
        rounds: [],
      };
    }

    const last = rounds[rounds.length - 1];
    const narrowMembers = last.members;
    const pts = last.pts;
    let decision: { rule: TieBreakReason; text: string } | null = null;

    if (narrowMembers.length === 2) {
      const other = narrowMembers[0].id === entryId ? narrowMembers[1] : narrowMembers[0];
      const ms = last.matches.find(
        (m) =>
          (m.aId === entryId && m.bId === other.id) ||
          (m.aId === other.id && m.bId === entryId)
      );
      if (ms && ms.winnerId) {
        const score =
          ms.aId === entryId ? `${ms.aScore}-${ms.bScore}` : `${ms.bScore}-${ms.aScore}`;
        decision = {
          rule: 'H2H',
          text:
            ms.winnerId === entryId
              ? `2명 동률(${pts}승) 맞대결에서 ${other.name}에게 ${score} 승 → ${auto.autoRank}위 확정`
              : `2명 동률(${pts}승) 맞대결에서 ${other.name}에게 ${score} 패 → ${auto.autoRank}위 확정`,
        };
      }
    }

    if (!decision) {
      const tbl = last.table;
      const myRow = tbl.find((r) => r.entryId === entryId);
      const memberCnt = narrowMembers.length;

      if (last.rule === 'H2H') {
        const orderStr = tbl.map((r) => `${r.name}(${r.h2h}승)`).join(' > ');
        const myWins = myRow ? `${myRow.h2h}승` : '';
        decision = {
          rule: 'H2H',
          text: `${memberCnt}명 동률(${pts}승) 맞대결 승자승(${myWins})으로 ${auto.autoRank}위 결정\n맞대결 승수: ${orderStr}`,
        };
      } else if (last.rule === 'DIFF') {
        const orderStr = tbl
          .map((r) => `${r.name}(${r.subDiff > 0 ? '+' : ''}${r.subDiff})`)
          .join(' > ');
        const myDiffStr = myRow
          ? `${myRow.subDiff > 0 ? '+' : ''}${myRow.subDiff} (${myRow.subFor}득/${myRow.subAgainst}실)`
          : '';
        const myH2H = myRow ? `${myRow.h2h}승` : '동률';
        decision = {
          rule: 'DIFF',
          text: `${memberCnt}명 동률(${pts}승) 맞대결 동률(${myH2H}) 후\n동률자 간 세트득실 ${myDiffStr}로 ${auto.autoRank}위 결정\n세트득실 비교: ${orderStr}`,
        };
      } else if (last.rule === 'SF') {
        const orderStr = tbl.map((r) => `${r.name}(${r.subFor}득)`).join(' > ');
        const myForStr = myRow ? `${myRow.subFor}득` : '';
        decision = {
          rule: 'SF',
          text: `${memberCnt}명 동률(${pts}승) 맞대결·세트득실 동률 후\n동률자 간 다득점(${myForStr})으로 ${auto.autoRank}위 결정\n다득점 비교: ${orderStr}`,
        };
      } else {
        decision = {
          rule: 'TIE',
          text: `${memberCnt}명 동률(${pts}승) 맞대결·세트득실·다득점 모두 동일\n완전 동률 (공동 ${auto.autoRank}위)`,
        };
      }
    }

    return {
      entryId,
      name: s.name,
      recordText,
      rank: finalRank,
      badge: auto.autoReason,
      summary: `${pts}승 동률 내 타이브레이크 적용`,
      decision,
      rounds,
    };
  }

  // ---------- 수동 순위 확정 반영 (resolveFinalRanks) ----------
  const manual = manualRanks || {};
  let hasUnresolvedTie = false;

  // 각 완전 동률 그룹의 수동 확정 유효성 체크 (baseRank ~ baseRank+len-1 범위 내만 인정)
  const validManualRank = new Map<string, number>();
  for (const tg of tieGroups) {
    const minR = tg.baseRank;
    const maxR = tg.baseRank + tg.members.length - 1;
    const used = new Set<number>();
    let assigned = 0;
    for (const m of tg.members) {
      const mr = manual[m.id];
      if (typeof mr === 'number' && mr >= minR && mr <= maxR && !used.has(mr)) {
        validManualRank.set(m.id, mr);
        used.add(mr);
        assigned++;
      }
    }
    if (assigned < tg.members.length) {
      hasUnresolvedTie = true;
    }
  }

  const standings: GroupStanding[] = group.entries.map((entry) => {
    const s = statsById.get(entry.id)!;
    const auto = autoById.get(entry.id)!;
    const isTie = Boolean(auto.tieKey);
    const manualR = isTie ? validManualRank.get(entry.id) : undefined;
    const finalRank = manualR ?? auto.autoRank;
    const isManualRank = manualR !== undefined;
    const rankLabel =
      isTie && !isManualRank ? `공동 ${auto.autoRank}위` : `${finalRank}위`;

    return {
      entry,
      played: s.played,
      wins: s.wins,
      losses: s.losses,
      setsWon: s.setsWon,
      setsLost: s.setsLost,
      setDiff: s.setDiff,
      rank: finalRank,
      autoRank: auto.autoRank,
      qualified: false,
      tieReason: auto.autoReason,
      isTie,
      isManualRank,
      tieKey: auto.tieKey,
      tieMembers: auto.tieMembers,
      tieBaseRank: auto.tieBaseRank,
      rankLabel,
      explain: buildExplain(entry.id, finalRank),
    };
  });

  // 최종 순위 오름차순 정렬 (수동 확정 순위 우선 -> 자동 순위 -> 가나다순)
  standings.sort((a, b) => {
    const ra = a.rank ?? 999;
    const rb = b.rank ?? 999;
    if (ra !== rb) return ra - rb;
    if (a.isManualRank !== b.isManualRank) return a.isManualRank ? -1 : 1;
    return a.entry.name.localeCompare(b.entry.name, 'ko');
  });

  standings.forEach((st, i) => {
    st.qualified = isComplete && i < qualifyTopN;
  });

  return {
    standings,
    completedCount,
    totalMatches: pairs.length,
    isComplete,
    tieGroups,
    hasUnresolvedTie,
  };
}
