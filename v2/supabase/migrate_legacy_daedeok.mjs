// v2/supabase/migrate_legacy_daedeok.mjs
// 기존 대덕밸리 운영 스키마(`pingpong.tournaments`)의 역대 리그 데이터를 **읽기 전용**으로 읽어
// 멀티 동호회 v2 정규화 테이블(`pingpong_v2.live_boards`, `board_placements`, `player_board_stats`, `head_to_head_logs`)로
// 100% 무손실 마이그레이션하는 멱등(idempotent) 스크립트.
//
// 실행: node v2/supabase/migrate_legacy_daedeok.mjs

const SB_URL = 'https://lkltfigaylemgsehkkdg.supabase.co';
const SB_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxrbHRmaWdheWxlbWdzZWhra2RnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTgwMDM2NzksImV4cCI6MjA3MzU3OTY3OX0.75jPhekoPJfsoeaTPSApbGVhq75ObzdYvYAXT_CBUak';

const CLUB_SLUG = 'daedeok-valley';
const CLUB_NAME = '대덕밸리 탁구동호회';

async function sbFetch(schema, path, options = {}) {
  const headers = {
    apikey: SB_KEY,
    Authorization: `Bearer ${SB_KEY}`,
    'Content-Type': 'application/json',
    'Accept-Profile': schema,
    'Content-Profile': schema,
    ...(options.headers || {}),
  };
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, { ...options, headers });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`[${schema}/${path}] HTTP ${res.status}: ${JSON.stringify(json)}`);
  }
  return json;
}

function cleanName(nm) {
  if (!nm) return null;
  const s = String(nm).trim();
  if (!s || s === '-' || s === '미정' || s === '?' || s === 'BYE') return null;
  return s;
}

function isDummyTournament(row) {
  const fd = row.full_data;
  if (!fd) return true;
  const d = String(fd.metadata?.date || row.match_date || '');
  const t = String(fd.metadata?.title || row.title || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return true;

  // 1. 금요일(getDay() === 5)이 아닌 날짜 제외 (dashboard.js isDummyOrTestSnapshot 100% 동일)
  const dt = new Date(`${d}T00:00:00`);
  if (!Number.isNaN(dt.getTime()) && dt.getDay() !== 5) return true;

  // 2. 2026-01-30 첫 정규 금요리그 이전 개발/테스트용 더미 기록(01-02, 01-16) 제외
  if (d < '2026-01-30') return true;

  // 3. 번외경기 / 테스트 / 시뮬레이션 제외
  if (/번외경기|test|테스트|시뮬레이션|더미|sample|통계캐시/i.test(t)) return true;

  // 4. 가나다순 고정 1조 더미 패턴 제외
  const pStateArr = Array.isArray(fd.playersState) ? fd.playersState : [];
  const t1 = pStateArr
    .filter((item) => Array.isArray(item) && item[1]?.where === 'team' && item[1]?.teamId === 'team-1')
    .map((item) => item[0]);
  if (t1.length === 5 && t1.join(',') === '김경태,김미경,김성호,김세중,김형찬') return true;

  return false;
}

async function main() {
  console.log('📡 1) 기존 pingpong.players(읽기 전용) 부수 맵 로드...');
  const legacyPlayers = await sbFetch('pingpong', 'players?select=name,grade');
  const gradeByName = new Map();
  for (const p of legacyPlayers || []) {
    if (!p?.name) continue;
    const raw = String(p.grade ?? '').trim();
    const label =
      raw === '선수' || raw === '선수부'
        ? '선수부'
        : raw === '희망' || raw === '희망부'
        ? '희망부'
        : /^\d+$/.test(raw)
        ? `${raw}부`
        : raw;
    gradeByName.set(String(p.name).trim(), label);
  }
  console.log(`   → 회원 부수 ${gradeByName.size}명 확인`);

  console.log('📡 2) 기존 pingpong.tournaments(읽기 전용) 전체 로드...');
  const rawRows = await sbFetch(
    'pingpong',
    'tournaments?select=match_date,title,groups_count,match_format,full_data&order=match_date.asc'
  );
  const validRows = (rawRows || []).filter((r) => !isDummyTournament(r) && r.full_data);
  console.log(`   → 전체 ${rawRows.length}행 중 실제 대회 ${validRows.length}회차 확인`);

  const usedSlugs = new Set();
  let migratedBoards = 0;
  let migratedPlacements = 0;
  let migratedStats = 0;
  let migratedH2H = 0;

  for (const row of validRows) {
    const fd = row.full_data;
    const date = String(fd.metadata?.date || row.match_date);
    const title = String(fd.metadata?.title || row.title || '정기리그');
    const isFull = fd.tournamentType === 'full';

    // 고유 슬러그 생성: club-daedeok-valley-YYYYMMDD
    let baseSlug = `club-${CLUB_SLUG}-${date.replace(/-/g, '')}`;
    let slug = baseSlug;
    let seq = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${seq++}`;
    }
    usedSlugs.add(slug);

    // 1. 참가자 & 조 편성 추출
    const attendees = new Set();
    const groupsMap = new Map(); // groupNo -> entries[]
    const pStateArr = Array.isArray(fd.playersState) ? fd.playersState : [];
    for (const item of pStateArr) {
      if (!Array.isArray(item) || item.length < 2) continue;
      const nm = cleanName(item[0]);
      const val = item[1];
      if (!nm || !val || typeof val !== 'object') continue;
      if (val.where === 'team') {
        attendees.add(nm);
        const m = String(val.teamId || '').match(/(\d+)/);
        const gNo = m ? Number(m[1]) : 1;
        if (!groupsMap.has(gNo)) groupsMap.set(gNo, []);
        groupsMap.get(gNo).push({
          id: `${CLUB_SLUG}::${nm}`,
          name: nm,
          club: CLUB_NAME,
          grade: gradeByName.get(nm) || '',
        });
      }
    }

    // 2. 경기 로그 & 개인 성적 집계
    const dayStats = new Map();
    const ensureDayStat = (nm) => {
      if (!dayStats.has(nm)) {
        dayStats.set(nm, { played: 0, wins: 0, losses: 0, setsWon: 0, setsLost: 0 });
      }
      return dayStats.get(nm);
    };

    const h2hRows = [];
    const seenMatchKey = new Set();
    let matchSeq = 0;

    const addMatch = (kind, roundLabel, p1, p2, s1, s2, rawKey) => {
      const n1 = cleanName(p1);
      const n2 = cleanName(p2);
      if (!n1 || !n2 || n1 === n2) return;
      if (!Number.isFinite(s1) || !Number.isFinite(s2) || (s1 === 0 && s2 === 0)) return;
      const winner = s1 > s2 ? n1 : s2 > s1 ? n2 : '';
      if (!winner) return;

      attendees.add(n1);
      attendees.add(n2);

      const st1 = ensureDayStat(n1);
      const st2 = ensureDayStat(n2);
      st1.played++;
      st2.played++;
      st1.setsWon += s1;
      st1.setsLost += s2;
      st2.setsWon += s2;
      st2.setsLost += s1;
      if (winner === n1) {
        st1.wins++;
        st2.losses++;
      } else {
        st2.wins++;
        st1.losses++;
      }

      let mk = rawKey || `m-${++matchSeq}`;
      while (seenMatchKey.has(`${kind}:${mk}`)) {
        mk = `${mk}-${++matchSeq}`;
      }
      seenMatchKey.add(`${kind}:${mk}`);

      h2hRows.push({
        board_slug: slug,
        div_id: 'club-main',
        kind,
        match_key: mk,
        round_label: roundLabel,
        p1_name: n1,
        p1_club: CLUB_NAME,
        p2_name: n2,
        p2_club: CLUB_NAME,
        s1,
        s2,
        winner_name: winner,
        is_co_champion: false,
        match_date: date,
        tournament_type: 'club_league',
      });
    };

    // 예선 경기 (resultsByTeam)
    const resByTeamArr = Array.isArray(fd.resultsByTeam) ? fd.resultsByTeam : [];
    for (const teamEntry of resByTeamArr) {
      if (!Array.isArray(teamEntry) || teamEntry.length < 2) continue;
      const [teamId, pairList] = teamEntry;
      if (!Array.isArray(pairList)) continue;
      for (const pairEntry of pairList) {
        if (!Array.isArray(pairEntry) || pairEntry.length < 2) continue;
        const [pairKey, resObj] = pairEntry;
        if (!pairKey || !resObj?.score) continue;
        const players = String(pairKey).split('|||');
        const pts = String(resObj.score).split('-');
        if (players.length !== 2 || pts.length !== 2) continue;
        addMatch(
          'group',
          '예선',
          players[0],
          players[1],
          parseInt(pts[0], 10),
          parseInt(pts[1], 10),
          `${teamId}:${pairKey}`
        );
      }
    }

    // 본선 경기 (bracketState)
    const bStateArr = Array.isArray(fd.bracketState) ? fd.bracketState : [];
    for (const bEntry of bStateArr) {
      if (!Array.isArray(bEntry) || bEntry.length < 2) continue;
      const [nodeKey, val] = bEntry;
      if (!nodeKey || !val || typeof val !== 'object') continue;
      const p1 = cleanName(val.p1);
      const p2 = cleanName(val.p2);
      const winner = cleanName(val.winner);
      if (!p1 || !p2 || !winner) continue;

      let s1 = 0;
      let s2 = 0;
      if (val.score && String(val.score).includes('-')) {
        const sp = String(val.score).split('-');
        s1 = parseInt(sp[0], 10);
        s2 = parseInt(sp[1], 10);
        if (winner === p1 && s1 < s2) [s1, s2] = [s2, s1];
        if (winner === p2 && s2 < s1) [s1, s2] = [s2, s1];
      } else {
        s1 = winner === p1 ? 2 : 0;
        s2 = winner === p2 ? 2 : 0;
      }
      const stageLabel = String(nodeKey).startsWith('L-') ? '본선(하위)' : '본선(상위)';
      addMatch('bracket', stageLabel, p1, p2, s1, s2, String(nodeKey));
    }

    // 3. 입상 기록 (finalSummary -> board_placements)
    const upper = fd.finalSummary?.upper || {};
    const lower = fd.finalSummary?.lower || {};
    const uWinner = cleanName(upper.winner);
    const uRunner = cleanName(upper.runnerUp);
    const uSemis = Array.isArray(upper.semiFinalists)
      ? upper.semiFinalists.map(cleanName).filter(Boolean)
      : cleanName(upper.third)
      ? String(upper.third)
          .split(',')
          .map((x) => cleanName(x))
          .filter(Boolean)
      : [];
    const lWinner = cleanName(lower.winner);
    const lRunner = cleanName(lower.runnerUp);

    [uWinner, uRunner, ...uSemis, lWinner, lRunner].filter(Boolean).forEach((nm) => attendees.add(nm));

    // 참가자 2명 미만 빈 스냅샷은 건너뜀
    if (attendees.size < 2 && h2hRows.length === 0) continue;

    const placementRows = [];
    const bestPlacementByName = new Map();
    const pushPlacement = (divId, divTitle, nm, placement, medalPoints) => {
      if (!nm) return;
      placementRows.push({
        board_slug: slug,
        div_id: divId,
        entry_id: `${CLUB_SLUG}::${nm}`,
        div_title: divTitle,
        event_type: 'singles',
        entry_name: nm,
        club_name: CLUB_NAME,
        grade: gradeByName.get(nm) || '',
        placement,
        medal_points: medalPoints,
        match_date: date,
        board_title: title,
        tournament_type: 'club_league',
      });
      if (!bestPlacementByName.has(nm)) {
        bestPlacementByName.set(nm, `${divTitle} ${placement}`);
      }
    };

    if (isFull) {
      pushPlacement('club-full', '전체부', uWinner, '우승', 6);
      pushPlacement('club-full', '전체부', uRunner, '준우승', 5);
      uSemis.forEach((nm) => pushPlacement('club-full', '전체부', nm, '공동 3등', 4));
    } else {
      pushPlacement('club-upper', '상위부', uWinner, '우승', 5);
      pushPlacement('club-upper', '상위부', uRunner, '준우승', 4);
      uSemis.forEach((nm) => pushPlacement('club-upper', '상위부', nm, '공동 3등', 3));
      pushPlacement('club-lower', '하위부', lWinner, '우승', 4);
      pushPlacement('club-lower', '하위부', lRunner, '준우승', 3);
    }

    // 4. player_board_stats 행 생성 (참가자 전원 포함 -> 출석 수 100% 정확!)
    const statRows = Array.from(attendees).map((nm) => {
      const st = dayStats.get(nm) || { played: 0, wins: 0, losses: 0, setsWon: 0, setsLost: 0 };
      return {
        board_slug: slug,
        div_id: 'club-main',
        player_key: `${nm}::${CLUB_NAME}`,
        player_name: nm,
        club_name: CLUB_NAME,
        grade: gradeByName.get(nm) || '',
        played: st.played,
        wins: st.wins,
        losses: st.losses,
        sets_won: st.setsWon,
        sets_lost: st.setsLost,
        best_placement: bestPlacementByName.get(nm) || '',
        match_date: date,
        tournament_type: 'club_league',
      };
    });

    // 5. live_boards UPSERT
    const groupsArr = Array.from(groupsMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([groupNo, entries]) => ({ groupNo, entries }));

    const datasetJson = {
      tournamentTitle: `${CLUB_NAME} · ${title}`,
      matchDate: date,
      location: CLUB_NAME,
      divisions: [
        {
          id: 'club-main',
          eventType: 'singles',
          gender: '남',
          title: `${title} (${attendees.size}명)`,
          defaultGrade: '',
          groups: groupsArr,
        },
      ],
    };

    await sbFetch('pingpong_v2', 'live_boards?on_conflict=slug', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        {
          slug,
          title: `${CLUB_NAME} · ${title}`,
          match_date: date,
          location: CLUB_NAME,
          tournament_type: 'club_league',
          status: 'finished',
          divisions_count: 1,
          entries_count: attendees.size,
          dataset_json: datasetJson,
        },
      ]),
    });
    migratedBoards++;

    if (placementRows.length > 0) {
      await sbFetch('pingpong_v2', 'board_placements?on_conflict=board_slug,div_id,entry_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(placementRows),
      });
      migratedPlacements += placementRows.length;
    }

    if (statRows.length > 0) {
      await sbFetch('pingpong_v2', 'player_board_stats?on_conflict=board_slug,div_id,player_key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(statRows),
      });
      migratedStats += statRows.length;
    }

    if (h2hRows.length > 0) {
      // 200건씩 청크 UPSERT
      for (let i = 0; i < h2hRows.length; i += 200) {
        const chunk = h2hRows.slice(i, i + 200);
        await sbFetch(
          'pingpong_v2',
          'head_to_head_logs?on_conflict=board_slug,div_id,kind,match_key',
          {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify(chunk),
          }
        );
      }
      migratedH2H += h2hRows.length;
    }

    process.stdout.write(`  ✓ ${date} ${title} (참가 ${attendees.size}명 · ${h2hRows.length}경기 · 입상 ${placementRows.length})\n`);
  }

  console.log('\n🎉 마이그레이션 완료!');
  console.log(`   - live_boards:        ${migratedBoards}회차`);
  console.log(`   - board_placements:   ${migratedPlacements}건`);
  console.log(`   - player_board_stats: ${migratedStats}건`);
  console.log(`   - head_to_head_logs:  ${migratedH2H}경기`);
}

main().catch((err) => {
  console.error('❌ 마이그레이션 오류:', err);
  process.exit(1);
});
