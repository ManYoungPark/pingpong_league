// v2/app/src/core/excelExporter.ts
// 대회 현황 대시보드 + 선수 목록 + 팀별 명단 + 동호회별 집계를 4개 시트 엑셀(.xlsx)로 즉시 다운로드
// SheetJS(xlsx)를 동적 import하여 일반 참가자 초기 번들에 0KB 부담!

import {
  buildMainBracket,
  computeGroupStandings,
  computePodiumAndPlacements,
  type DaejeonTournamentDataset,
  type GroupMatchScore,
} from './tournamentEngine';

export interface DivisionDashboardRow {
  divisionId: string;
  eventType: 'singles' | 'team';
  gender: '남' | '여';
  title: string;
  entryCount: number;
  groupCount: number;
  completedGroups: number;
  bracketSize: number;
  champion: string;
  runnerUp: string;
  semis: string;
}

export interface ClubSummaryRow {
  club: string;
  singlesCount: number;
  teamCount: number;
  teamMembersCount: number;
  totalEntries: number;
}

export function buildTournamentDashboardData(
  dataset: DaejeonTournamentDataset,
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>,
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>
): {
  divisionRows: DivisionDashboardRow[];
  clubRows: ClubSummaryRow[];
  totals: {
    divisions: number;
    singles: number;
    teams: number;
    totalGroups: number;
    completedGroups: number;
    uniqueClubs: number;
  };
} {
  const divisionRows: DivisionDashboardRow[] = [];
  const clubMap = new Map<string, ClubSummaryRow>();

  const ensureClub = (clubName: string) => {
    const key = clubName.trim() || '무소속';
    if (!clubMap.has(key)) {
      clubMap.set(key, {
        club: key,
        singlesCount: 0,
        teamCount: 0,
        teamMembersCount: 0,
        totalEntries: 0,
      });
    }
    return clubMap.get(key)!;
  };

  let totalSingles = 0;
  let totalTeams = 0;
  let totalGroups = 0;
  let totalCompletedGroups = 0;

  for (const div of dataset.divisions) {
    const gScores = groupScoresByDiv[div.id] || {};
    const bScores = bracketScoresByDiv[div.id] || {};

    let completedGroups = 0;
    let entryCount = 0;

    for (const g of div.groups) {
      totalGroups++;
      if (computeGroupStandings(g, gScores).isComplete) {
        completedGroups++;
        totalCompletedGroups++;
      }
      entryCount += g.entries.length;
      for (const e of g.entries) {
        if (div.eventType === 'singles') {
          totalSingles++;
          const c = ensureClub(e.club);
          c.singlesCount++;
          c.totalEntries++;
        } else {
          totalTeams++;
          // 팀명 뒤의 A/B/C/1/2 구분자를 떼어 동호회 기준 집계
          const baseClub = e.name.replace(/[A-Za-z0-9]+$/, '').trim() || e.name;
          const c = ensureClub(baseClub);
          c.teamCount++;
          c.teamMembersCount += e.roster?.length || 0;
          c.totalEntries++;
        }
      }
    }

    const bracket = buildMainBracket(div, gScores, bScores);
    const { podium } = computePodiumAndPlacements(bracket.rounds);

    divisionRows.push({
      divisionId: div.id,
      eventType: div.eventType,
      gender: div.gender,
      title: div.title,
      entryCount,
      groupCount: div.groups.length,
      completedGroups,
      bracketSize: bracket.bracketSize,
      champion: podium.champion ? `${podium.champion.name} (${podium.champion.club})` : '-',
      runnerUp: podium.runnerUp ? `${podium.runnerUp.name} (${podium.runnerUp.club})` : '-',
      semis: podium.semis.length
        ? podium.semis.map((s) => `${s.name}(${s.club})`).join(', ')
        : '-',
    });
  }

  const clubRows = Array.from(clubMap.values()).sort(
    (a, b) => b.singlesCount + b.teamMembersCount - (a.singlesCount + a.teamMembersCount)
  );

  return {
    divisionRows,
    clubRows,
    totals: {
      divisions: dataset.divisions.length,
      singles: totalSingles,
      teams: totalTeams,
      totalGroups,
      completedGroups: totalCompletedGroups,
      uniqueClubs: clubRows.length,
    },
  };
}

export async function exportTournamentToExcel(
  dataset: DaejeonTournamentDataset,
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>,
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>
): Promise<void> {
  const XLSX = await import('xlsx');
  const { divisionRows, clubRows } = buildTournamentDashboardData(
    dataset,
    groupScoresByDiv,
    bracketScoresByDiv
  );

  const wb = XLSX.utils.book_new();

  // 1. 시트 1: 대회_요약_대시보드
  const summarySheetRows = divisionRows.map((d, i) => ({
    번호: i + 1,
    구분: d.eventType === 'team' ? '단체전' : `${d.gender}자 단식`,
    종목명: d.title,
    참가수: `${d.entryCount}${d.eventType === 'team' ? '팀' : '명'}`,
    예선조수: d.groupCount,
    예선완료조: d.completedGroups,
    예선진행률: `${d.groupCount ? Math.round((d.completedGroups / d.groupCount) * 100) : 0}%`,
    본선규모: `${d.bracketSize}강`,
    우승: d.champion,
    준우승: d.runnerUp,
    공동3위_4강: d.semis,
  }));
  const wsSummary = XLSX.utils.json_to_sheet(summarySheetRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, '대회_요약_대시보드');

  // 2. 시트 2: 개인단식_참가자_목록
  const singlesRows: Record<string, string | number>[] = [];
  for (const div of dataset.divisions.filter((d) => d.eventType === 'singles')) {
    const gScores = groupScoresByDiv[div.id] || {};
    const bScores = bracketScoresByDiv[div.id] || {};
    const bracket = buildMainBracket(div, gScores, bScores);
    const { placementMap } = computePodiumAndPlacements(bracket.rounds);

    for (const g of div.groups) {
      const { standings, isComplete } = computeGroupStandings(g, gScores);
      for (const st of standings) {
        const finalRank = placementMap.get(st.entry.id);
        singlesRows.push({
          종목: div.title,
          성별: div.gender,
          조: `${g.groupNo}조`,
          선수명: st.entry.name,
          부수: st.entry.grade,
          소속동호회: st.entry.club,
          예선전적: st.played > 0 ? `${st.wins}승 ${st.losses}패` : '대기',
          예선순위: st.rank ? `${st.rank}위` : '-',
          본선진출: isComplete ? (st.qualified ? '진출' : '예선탈락') : '진행중',
          최종성적: finalRank || (isComplete && !st.qualified ? '예선탈락' : '-'),
        });
      }
    }
  }
  const wsSingles = XLSX.utils.json_to_sheet(
    singlesRows.length ? singlesRows : [{ 안내: '개인단식 데이터가 없습니다.' }]
  );
  XLSX.utils.book_append_sheet(wb, wsSingles, '개인단식_참가자목록');

  // 3. 시트 3: 단체전_팀별_목록
  const teamRows: Record<string, string | number>[] = [];
  for (const div of dataset.divisions.filter((d) => d.eventType === 'team')) {
    const gScores = groupScoresByDiv[div.id] || {};
    const bScores = bracketScoresByDiv[div.id] || {};
    const bracket = buildMainBracket(div, gScores, bScores);
    const { placementMap } = computePodiumAndPlacements(bracket.rounds);

    for (const g of div.groups) {
      const { standings, isComplete } = computeGroupStandings(g, gScores);
      for (const st of standings) {
        const finalRank = placementMap.get(st.entry.id);
        const rosterText = (st.entry.roster || [])
          .map((m) => `${m.name}${m.grade ? `(${m.grade})` : ''}`)
          .join(', ');
        teamRows.push({
          종목: div.title,
          성별: div.gender,
          조: `${g.groupNo}조`,
          팀명: st.entry.name,
          부수: st.entry.grade,
          인원수: st.entry.roster?.length || 0,
          출전선수명단: rosterText,
          예선전적: st.played > 0 ? `${st.wins}승 ${st.losses}패` : '대기',
          예선순위: st.rank ? `${st.rank}위` : '-',
          최종성적: finalRank || (isComplete && !st.qualified ? '예선탈락' : '-'),
        });
      }
    }
  }
  const wsTeams = XLSX.utils.json_to_sheet(
    teamRows.length ? teamRows : [{ 안내: '단체전 데이터가 없습니다.' }]
  );
  XLSX.utils.book_append_sheet(wb, wsTeams, '단체전_팀별목록');

  // 4. 시트 4: 동호회별_참가현황
  const clubSheetRows = clubRows.map((c, idx) => ({
    순위: idx + 1,
    동호회명: c.club,
    단식참가인원: c.singlesCount,
    단체전출전팀수: c.teamCount,
    단체전등록인원: c.teamMembersCount,
    총엔트리수: c.totalEntries,
  }));
  const wsClubs = XLSX.utils.json_to_sheet(clubSheetRows);
  XLSX.utils.book_append_sheet(wb, wsClubs, '동호회별_참가현황');

  const safeName = dataset.tournamentTitle.replace(/[\\/:*?"<>|]/g, '_');
  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${safeName}_현황및결과_${dateStr}.xlsx`);
}
