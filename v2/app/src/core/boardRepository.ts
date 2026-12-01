// v2/app/src/core/boardRepository.ts
// Supabase `pingpong_v2` 스키마 연동 리포지토리
// - live_boards: 대회 개설/엑셀 업로드 대진표 영구 저장 (?t=slug 공유)
// - live_match_scores: 경기별 원자적 UPSERT (20개 코트 동시 입력 충돌 0%)
// - 스키마 미적용/오프라인 환경에서도 앱이 깨지지 않도록 graceful fallback 보장

import { sbV2 } from './supabase';
import type { DaejeonTournamentDataset, GroupMatchScore } from './tournamentEngine';
import { computeBoardAnalytics } from './engine/analyticsEngine';

export interface SavedBoardSummary {
  id: string;
  slug: string;
  title: string;
  match_date: string;
  location: string;
  tournament_type: 'club_league' | 'open_tournament';
  status: 'draft' | 'open' | 'live' | 'finished';
  divisions_count: number;
  entries_count: number;
  updated_at: string;
}

export interface LoadedBoardData {
  summary: SavedBoardSummary;
  dataset: DaejeonTournamentDataset;
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
}

export interface DbHealthResult {
  connected: boolean;
  reason?: string;
}

/** URL·QR 친화적인 짧은 대회 슬러그 생성 (예: t-20261130-k7m2) */
export function generateBoardSlug(prefix = 't'): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${datePart}-${rand}`;
}

/** `pingpong_v2.live_boards` 테이블 연결 상태 점검 */
export async function checkLiveBoardsDb(): Promise<DbHealthResult> {
  try {
    const { error } = await sbV2.from('live_boards').select('slug').limit(1);
    if (error) {
      return { connected: false, reason: error.message };
    }
    return { connected: true };
  } catch (e) {
    return { connected: false, reason: e instanceof Error ? e.message : 'network error' };
  }
}

/** 저장된 대회 목록 조회 (dataset_json 제외 초경량 쿼리) */
export async function listSavedBoards(limit = 30): Promise<{
  connected: boolean;
  boards: SavedBoardSummary[];
  error?: string;
}> {
  try {
    const { data, error } = await sbV2
      .from('live_boards')
      .select(
        'id, slug, title, match_date, location, tournament_type, status, divisions_count, entries_count, updated_at'
      )
      .order('updated_at', { ascending: false })
      .limit(limit);

    if (error) {
      return { connected: false, boards: [], error: error.message };
    }
    return { connected: true, boards: (data || []) as SavedBoardSummary[] };
  } catch (e) {
    return {
      connected: false,
      boards: [],
      error: e instanceof Error ? e.message : 'unknown error',
    };
  }
}

/** 대회 보드 + 모든 경기 스코어 일괄 로드 (1+1 쿼리) */
export async function loadBoardBySlug(slug: string): Promise<{
  ok: boolean;
  data?: LoadedBoardData;
  error?: string;
}> {
  try {
    const { data: boardRow, error: boardErr } = await sbV2
      .from('live_boards')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (boardErr) return { ok: false, error: boardErr.message };
    if (!boardRow) return { ok: false, error: '해당 대회를 DB에서 찾을 수 없습니다.' };

    const { data: scoreRows, error: scoreErr } = await sbV2
      .from('live_match_scores')
      .select('div_id, kind, match_key, s1, s2')
      .eq('board_slug', slug);

    if (scoreErr) return { ok: false, error: scoreErr.message };

    const groupScoresByDiv: Record<string, Record<string, GroupMatchScore>> = {};
    const bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>> = {};

    for (const row of scoreRows || []) {
      const target = row.kind === 'bracket' ? bracketScoresByDiv : groupScoresByDiv;
      if (!target[row.div_id]) target[row.div_id] = {};
      target[row.div_id][row.match_key] = { s1: Number(row.s1), s2: Number(row.s2) };
    }

    const summary: SavedBoardSummary = {
      id: boardRow.id,
      slug: boardRow.slug,
      title: boardRow.title,
      match_date: boardRow.match_date,
      location: boardRow.location,
      tournament_type: boardRow.tournament_type,
      status: boardRow.status,
      divisions_count: boardRow.divisions_count,
      entries_count: boardRow.entries_count,
      updated_at: boardRow.updated_at,
    };

    return {
      ok: true,
      data: {
        summary,
        dataset: boardRow.dataset_json as DaejeonTournamentDataset,
        groupScoresByDiv,
        bracketScoresByDiv,
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'network error' };
  }
}

/** 특정 board_slug의 스코어만 조회 (기본 탑재 대회 등에서 사용) */
export async function loadBoardScoresOnly(slug: string): Promise<{
  ok: boolean;
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
}> {
  try {
    const { data: scoreRows, error } = await sbV2
      .from('live_match_scores')
      .select('div_id, kind, match_key, s1, s2')
      .eq('board_slug', slug);

    if (error || !scoreRows) {
      return { ok: false, groupScoresByDiv: {}, bracketScoresByDiv: {} };
    }

    const groupScoresByDiv: Record<string, Record<string, GroupMatchScore>> = {};
    const bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>> = {};

    for (const row of scoreRows) {
      const target = row.kind === 'bracket' ? bracketScoresByDiv : groupScoresByDiv;
      if (!target[row.div_id]) target[row.div_id] = {};
      target[row.div_id][row.match_key] = { s1: Number(row.s1), s2: Number(row.s2) };
    }

    return { ok: true, groupScoresByDiv, bracketScoresByDiv };
  } catch {
    return { ok: false, groupScoresByDiv: {}, bracketScoresByDiv: {} };
  }
}

/** 대회 보드 저장/갱신 (UPSERT by slug) */
export async function saveBoardToDb(params: {
  slug: string;
  dataset: DaejeonTournamentDataset;
  matchDate?: string;
  location?: string;
  tournamentType?: 'club_league' | 'open_tournament';
  clubSlug?: string;
}): Promise<{ ok: boolean; slug: string; error?: string }> {
  const { slug, dataset, matchDate, location, tournamentType, clubSlug } = params;
  const entriesCount = dataset.divisions.reduce(
    (sum, d) => sum + d.groups.reduce((gs, g) => gs + g.entries.length, 0),
    0
  );

  const baseRow = {
    slug,
    title: dataset.tournamentTitle,
    match_date: matchDate || new Date().toISOString().slice(0, 10),
    location: location || '',
    tournament_type: tournamentType || 'open_tournament',
    club_slug: clubSlug || null,
    status: 'live' as const,
    divisions_count: dataset.divisions.length,
    entries_count: entriesCount,
    dataset_json: dataset,
  };

  try {
    const { error } = await sbV2.from('live_boards').upsert(baseRow, { onConflict: 'slug' });

    if (error && clubSlug && error.code === '23503') {
      // club_directory 미등록 테스트 슬러그 예외 방어
      const { error: retryErr } = await sbV2
        .from('live_boards')
        .upsert({ ...baseRow, club_slug: null }, { onConflict: 'slug' });
      if (retryErr) return { ok: false, slug, error: retryErr.message };
      return { ok: true, slug };
    }

    if (error) return { ok: false, slug, error: error.message };
    return { ok: true, slug };
  } catch (e) {
    return { ok: false, slug, error: e instanceof Error ? e.message : 'network error' };
  }
}

/** 단일 경기 스코어 원자적 UPSERT (20개 코트 동시 입력 충돌 0%) */
export async function upsertMatchScoreToDb(
  boardSlug: string,
  divId: string,
  kind: 'group' | 'bracket',
  matchKey: string,
  score: GroupMatchScore
): Promise<boolean> {
  try {
    const { error } = await sbV2.from('live_match_scores').upsert(
      {
        board_slug: boardSlug,
        div_id: divId,
        kind,
        match_key: matchKey,
        s1: score.s1,
        s2: score.s2,
      },
      { onConflict: 'board_slug,div_id,kind,match_key' }
    );
    return !error;
  } catch {
    return false;
  }
}

/** 다수 경기 스코어 일괄 UPSERT (AI 기록지 반영 · 데모 채우기 · 백업 복원용) */
export async function upsertBulkScoresToDb(
  boardSlug: string,
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>,
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>
): Promise<boolean> {
  const rows: Array<{
    board_slug: string;
    div_id: string;
    kind: 'group' | 'bracket';
    match_key: string;
    s1: number;
    s2: number;
  }> = [];

  for (const [divId, map] of Object.entries(groupScoresByDiv)) {
    for (const [matchKey, score] of Object.entries(map)) {
      rows.push({
        board_slug: boardSlug,
        div_id: divId,
        kind: 'group',
        match_key: matchKey,
        s1: score.s1,
        s2: score.s2,
      });
    }
  }
  for (const [divId, map] of Object.entries(bracketScoresByDiv)) {
    for (const [matchKey, score] of Object.entries(map)) {
      rows.push({
        board_slug: boardSlug,
        div_id: divId,
        kind: 'bracket',
        match_key: matchKey,
        s1: score.s1,
        s2: score.s2,
      });
    }
  }

  if (rows.length === 0) return true;

  try {
    const CHUNK_SIZE = 500;
    for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
      const chunk = rows.slice(i, i + CHUNK_SIZE);
      const { error } = await sbV2
        .from('live_match_scores')
        .upsert(chunk, { onConflict: 'board_slug,div_id,kind,match_key' });
      if (error) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** 단일 경기 스코어 1건만 삭제 (미입력 상태로 되돌리기) */
export async function deleteSingleMatchScoreFromDb(
  boardSlug: string,
  divId: string,
  kind: 'group' | 'bracket',
  matchKey: string
): Promise<boolean> {
  try {
    const { error: err1 } = await sbV2
      .from('live_match_scores')
      .delete()
      .eq('board_slug', boardSlug)
      .eq('div_id', divId)
      .eq('kind', kind)
      .eq('match_key', matchKey);
    await sbV2
      .from('head_to_head_logs')
      .delete()
      .eq('board_slug', boardSlug)
      .eq('div_id', divId)
      .eq('kind', kind)
      .eq('match_key', matchKey);
    return !err1;
  } catch {
    return false;
  }
}

/** 특정 부문(또는 전체) 스코어 삭제 (초기화용) */
export async function clearBoardScoresInDb(boardSlug: string, divId?: string): Promise<boolean> {
  try {
    let query = sbV2.from('live_match_scores').delete().eq('board_slug', boardSlug);
    if (divId) query = query.eq('div_id', divId);
    const { error } = await query;
    return !error;
  } catch {
    return false;
  }
}

/** 저장된 대회 보드 삭제 */
export async function deleteSavedBoardFromDb(slug: string): Promise<boolean> {
  try {
    const { error } = await sbV2.from('live_boards').delete().eq('slug', slug);
    return !error;
  } catch {
    return false;
  }
}

/**
 * 대회/리그 마감 & 통계 전처리 정산 (board_placements + player_board_stats + head_to_head_logs)
 * - 오픈대회 & 동호회 리그 공용! 1클릭으로 DB 요약 테이블에 영구 집계
 */
export async function finalizeBoardAnalyticsToDb(params: {
  slug: string;
  dataset: DaejeonTournamentDataset;
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  markFinished?: boolean;
  tournamentType?: 'club_league' | 'open_tournament';
}): Promise<{
  ok: boolean;
  placementsCount: number;
  playersCount: number;
  matchesCount: number;
  error?: string;
}> {
  const {
    slug,
    dataset,
    groupScoresByDiv,
    bracketScoresByDiv,
    markFinished = true,
    tournamentType = 'open_tournament',
  } = params;

  const matchDate = dataset.matchDate && /^\d{4}-\d{2}-\d{2}$/.test(dataset.matchDate)
    ? dataset.matchDate
    : new Date().toISOString().slice(0, 10);

  // 1. 먼저 원본 live_boards & live_match_scores 보장
  const savedBoard = await saveBoardToDb({
    slug,
    dataset,
    matchDate,
    location: dataset.location,
    tournamentType,
  });
  if (!savedBoard.ok) {
    return {
      ok: false,
      placementsCount: 0,
      playersCount: 0,
      matchesCount: 0,
      error: savedBoard.error,
    };
  }
  await upsertBulkScoresToDb(slug, groupScoresByDiv, bracketScoresByDiv);

  // 2. 순수 분석 엔진으로 입상·개인전적·상대전적 계산
  const analytics = computeBoardAnalytics(dataset, groupScoresByDiv, bracketScoresByDiv);

  const placementRows: Array<Record<string, unknown>> = [];
  for (const row of analytics.podiumByDiv) {
    const pushEntry = (
      entry: { id: string; name: string; club: string; grade: string },
      placement: string,
      medalPoints: number
    ) => {
      placementRows.push({
        board_slug: slug,
        div_id: row.divId,
        entry_id: entry.id,
        div_title: row.divTitle,
        event_type: row.eventType,
        entry_name: entry.name,
        club_name: entry.club || '무소속',
        grade: entry.grade || '',
        placement,
        medal_points: medalPoints,
        match_date: matchDate,
        board_title: dataset.tournamentTitle,
        tournament_type: tournamentType,
      });
    };

    row.champions.forEach((e) => pushEntry(e, row.isCoChampion ? '공동우승' : '우승', 4));
    if (row.runnerUp) pushEntry(row.runnerUp, '준우승', 3);
    row.thirds.forEach((e) => pushEntry(e, '공동 3등', 2));
    row.quarters.forEach((e) => pushEntry(e, '8강', 1));
  }

  const playerRows = analytics.playerStats
    .filter((p) => p.played > 0 || p.bestPlacement)
    .map((p) => ({
      board_slug: slug,
      div_id: p.divIds[0] || 'all',
      player_key: p.key,
      player_name: p.name,
      club_name: p.club,
      grade: p.grade,
      played: p.played,
      wins: p.wins,
      losses: p.losses,
      sets_won: p.setsWon,
      sets_lost: p.setsLost,
      best_placement: p.bestPlacement,
      match_date: matchDate,
      tournament_type: tournamentType,
    }));

  const h2hRows = analytics.h2hLogs.map((m) => ({
    board_slug: slug,
    div_id: m.divId,
    kind: m.kind,
    match_key: m.matchKey,
    round_label: m.roundLabel,
    p1_name: m.p1Name,
    p1_club: m.p1Club,
    p2_name: m.p2Name,
    p2_club: m.p2Club,
    s1: m.s1,
    s2: m.s2,
    winner_name: m.winnerName,
    is_co_champion: m.isCoChampion,
    match_date: matchDate,
    tournament_type: tournamentType,
  }));

  try {
    const CHUNK = 500;
    for (let i = 0; i < placementRows.length; i += CHUNK) {
      const { error } = await sbV2
        .from('board_placements')
        .upsert(placementRows.slice(i, i + CHUNK), {
          onConflict: 'board_slug,div_id,entry_id',
        });
      if (error) {
        return { ok: false, placementsCount: 0, playersCount: 0, matchesCount: 0, error: error.message };
      }
    }

    for (let i = 0; i < playerRows.length; i += CHUNK) {
      const { error } = await sbV2
        .from('player_board_stats')
        .upsert(playerRows.slice(i, i + CHUNK), {
          onConflict: 'board_slug,div_id,player_key',
        });
      if (error) {
        return { ok: false, placementsCount: 0, playersCount: 0, matchesCount: 0, error: error.message };
      }
    }

    for (let i = 0; i < h2hRows.length; i += CHUNK) {
      const { error } = await sbV2
        .from('head_to_head_logs')
        .upsert(h2hRows.slice(i, i + CHUNK), {
          onConflict: 'board_slug,div_id,kind,match_key',
        });
      if (error) {
        return { ok: false, placementsCount: 0, playersCount: 0, matchesCount: 0, error: error.message };
      }
    }

    if (markFinished) {
      await sbV2.from('live_boards').update({ status: 'finished' }).eq('slug', slug);
    }

    return {
      ok: true,
      placementsCount: placementRows.length,
      playersCount: playerRows.length,
      matchesCount: h2hRows.length,
    };
  } catch (e) {
    return {
      ok: false,
      placementsCount: 0,
      playersCount: 0,
      matchesCount: 0,
      error: e instanceof Error ? e.message : 'network error',
    };
  }
}

export interface ClubCumulativeDbData {
  connected: boolean;
  leagueCount: number;
  placements: Array<{
    board_slug: string;
    div_id: string;
    div_title: string;
    board_title: string;
    entry_name: string;
    placement: string;
    medal_points: number;
    match_date: string;
  }>;
  playerRows: Array<{
    board_slug: string;
    player_name: string;
    grade: string;
    played: number;
    wins: number;
    losses: number;
    sets_won: number;
    sets_lost: number;
    best_placement: string;
    match_date: string;
  }>;
  h2hRows: Array<{
    board_slug: string;
    kind: 'group' | 'bracket';
    round_label: string;
    p1_name: string;
    p2_name: string;
    s1: number;
    s2: number;
    winner_name: string;
    is_co_champion: boolean;
    match_date: string;
  }>;
}

async function fetchAllByPrefix<T>(
  table: string,
  columns: string,
  prefix: string
): Promise<{ ok: boolean; rows: T[] }> {
  const PAGE = 1000;
  const rows: T[] = [];
  for (let offset = 0; offset < 50000; offset += PAGE) {
    const { data, error } = await sbV2
      .from(table)
      .select(columns)
      .like('board_slug', prefix)
      .range(offset, offset + PAGE - 1);
    if (error) return { ok: false, rows: [] };
    const chunk = (data || []) as T[];
    rows.push(...chunk);
    if (chunk.length < PAGE) break;
  }
  return { ok: true, rows };
}

/** 특정 동호회(club-{slug}-%)의 역대 누적 통계(입상·개인전적·상대전적) 전체 페이지네이션 일괄 조회 */
export async function loadClubCumulativeStats(clubSlug: string): Promise<ClubCumulativeDbData> {
  const prefix = `club-${clubSlug}-%`;
  try {
    const [pRes, sRes, hRes] = await Promise.all([
      fetchAllByPrefix<ClubCumulativeDbData['placements'][number]>(
        'board_placements',
        'board_slug, div_id, div_title, board_title, entry_name, placement, medal_points, match_date',
        prefix
      ),
      fetchAllByPrefix<ClubCumulativeDbData['playerRows'][number]>(
        'player_board_stats',
        'board_slug, player_name, grade, played, wins, losses, sets_won, sets_lost, best_placement, match_date',
        prefix
      ),
      fetchAllByPrefix<ClubCumulativeDbData['h2hRows'][number]>(
        'head_to_head_logs',
        'board_slug, kind, round_label, p1_name, p2_name, s1, s2, winner_name, is_co_champion, match_date',
        prefix
      ),
    ]);

    if (!pRes.ok || !sRes.ok || !hRes.ok) {
      return { connected: false, leagueCount: 0, placements: [], playerRows: [], h2hRows: [] };
    }

    const placements = pRes.rows;
    const playerRows = sRes.rows;
    const h2hRows = hRes.rows;

    const slugs = new Set<string>();
    placements.forEach((x) => slugs.add(x.board_slug));
    playerRows.forEach((x) => slugs.add(x.board_slug));
    h2hRows.forEach((x) => slugs.add(x.board_slug));

    return {
      connected: true,
      leagueCount: slugs.size,
      placements,
      playerRows,
      h2hRows,
    };
  } catch {
    return { connected: false, leagueCount: 0, placements: [], playerRows: [], h2hRows: [] };
  }
}

export interface ClubHistoryListItem {
  slug: string;
  title: string;
  match_date: string;
  entries_count: number;
  status: string;
}

export interface ClubHistoryDetail {
  slug: string;
  title: string;
  match_date: string;
  entries_count: number;
  dataset: DaejeonTournamentDataset;
  placements: Array<{
    div_id: string;
    div_title: string;
    entry_name: string;
    placement: string;
    medal_points: number;
  }>;
  h2hRows: Array<{
    kind: 'group' | 'bracket';
    match_key: string;
    round_label: string;
    p1_name: string;
    p2_name: string;
    s1: number;
    s2: number;
    winner_name: string;
    is_co_champion: boolean;
  }>;
}

/** 특정 동호회 역대 기록실 목록 조회 (최신순, 경기 기록이 있는 완료 회차 우선) */
export async function listClubHistoryBoards(clubSlug: string): Promise<{
  connected: boolean;
  items: ClubHistoryListItem[];
}> {
  const prefix = `club-${clubSlug}-%`;
  try {
    const { data, error } = await sbV2
      .from('live_boards')
      .select('slug, title, match_date, entries_count, status')
      .like('slug', prefix)
      .order('match_date', { ascending: false })
      .order('slug', { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return { connected: false, items: [] };
    return {
      connected: true,
      items: (data as ClubHistoryListItem[]).filter((x) => (x.entries_count || 0) >= 2),
    };
  } catch {
    return { connected: false, items: [] };
  }
}

/** 특정 과거 회차 1건의 조편성 · 입상 · 예선/본선 경기 전체 조회 */
export async function loadClubHistoryDetail(slug: string): Promise<ClubHistoryDetail | null> {
  try {
    const [bRes, pRes, hRes] = await Promise.all([
      sbV2
        .from('live_boards')
        .select('slug, title, match_date, entries_count, dataset_json')
        .eq('slug', slug)
        .maybeSingle(),
      sbV2
        .from('board_placements')
        .select('div_id, div_title, entry_name, placement, medal_points')
        .eq('board_slug', slug),
      sbV2
        .from('head_to_head_logs')
        .select('kind, match_key, round_label, p1_name, p2_name, s1, s2, winner_name, is_co_champion')
        .eq('board_slug', slug)
        .limit(1000),
    ]);

    if (bRes.error || !bRes.data) return null;
    const row = bRes.data as {
      slug: string;
      title: string;
      match_date: string;
      entries_count: number;
      dataset_json: DaejeonTournamentDataset;
    };

    return {
      slug: row.slug,
      title: row.title,
      match_date: row.match_date,
      entries_count: row.entries_count,
      dataset: row.dataset_json,
      placements: (pRes.data || []) as ClubHistoryDetail['placements'],
      h2hRows: (hRes.data || []) as ClubHistoryDetail['h2hRows'],
    };
  } catch {
    return null;
  }
}
