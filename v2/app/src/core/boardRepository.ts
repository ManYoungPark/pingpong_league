// v2/app/src/core/boardRepository.ts
// Supabase `pingpong_v2` 스키마 연동 리포지토리
// - live_boards: 대회 개설/엑셀 업로드 대진표 영구 저장 (?t=slug 공유)
// - live_match_scores: 경기별 원자적 UPSERT (20개 코트 동시 입력 충돌 0%)
// - 스키마 미적용/오프라인 환경에서도 앱이 깨지지 않도록 graceful fallback 보장

import { sbV2 } from './supabase';
import type { DaejeonTournamentDataset, GroupMatchScore } from './tournamentEngine';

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
}): Promise<{ ok: boolean; slug: string; error?: string }> {
  const { slug, dataset, matchDate, location, tournamentType } = params;
  const entriesCount = dataset.divisions.reduce(
    (sum, d) => sum + d.groups.reduce((gs, g) => gs + g.entries.length, 0),
    0
  );

  try {
    const { error } = await sbV2.from('live_boards').upsert(
      {
        slug,
        title: dataset.tournamentTitle,
        match_date: matchDate || new Date().toISOString().slice(0, 10),
        location: location || '',
        tournament_type: tournamentType || 'open_tournament',
        status: 'live',
        divisions_count: dataset.divisions.length,
        entries_count: entriesCount,
        dataset_json: dataset,
      },
      { onConflict: 'slug' }
    );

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
