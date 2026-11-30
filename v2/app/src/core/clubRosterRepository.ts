// v2/app/src/core/clubRosterRepository.ts
// 동호회별 독립 회원 명단 & 자체 부수 DB 리포지토리 (`pingpong_v2.club_roster`, club_slug 격리)
// - 대덕밸리(`daedeok-valley`) 최초 로드 시 `pingpong_v2.club_roster`가 비어 있으면
//   기존 운영 테이블(`pingpong.players`)을 **읽기 전용(SELECT ONLY)**으로 조회해 실회원/부수를 가져옴
// - 모든 추가·부수변경·휴면전환·삭제는 100% `pingpong_v2.club_roster` 안에서만 클럽별로 독립 수행!

import { createClient } from '@supabase/supabase-js';
import { sbV2 } from './supabase';
import { gradeLabelToNum, type ClubMember } from './engine/clubLeagueEngine';

const SB_URL = import.meta.env.VITE_SUPABASE_URL || 'https://lkltfigaylemgsehkkdg.supabase.co';
const SB_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxrbHRmaWdheWxlbWdzZWhra2RnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTgwMDM2NzksImV4cCI6MjA3MzU3OTY3OX0.75jPhekoPJfsoeaTPSApbGVhq75ObzdYvYAXT_CBUak';

// 기존 대덕밸리 운영 테이블 읽기 전용 클라이언트 (절대 쓰기 호출 금지!)
const sbLegacyReadOnly = createClient(SB_URL, SB_ANON_KEY, {
  db: { schema: 'pingpong' },
});

function normalizeGradeLabel(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '5부';
  if (s === '선수' || s === '선수부') return '선수부';
  if (s === '희망' || s === '희망부') return '희망부';
  if (/^\d+$/.test(s)) return `${s}부`;
  return s;
}

export interface LoadClubRosterResult {
  rosterDbConnected: boolean;
  source: 'v2_db' | 'legacy_readonly' | 'none';
  members: ClubMember[];
}

/** 클럽별 회원 명단 조회 (`pingpong_v2.club_roster` 우선 -> 대덕밸리는 `pingpong.players` 읽기 전용 fallback) */
export async function loadClubRosterFromDb(clubSlug: string): Promise<LoadClubRosterResult> {
  // 1. `pingpong_v2.club_roster`에서 해당 클럽만 조회
  try {
    const { data, error } = await sbV2
      .from('club_roster')
      .select('club_slug, member_name, club_grade, grade_num, is_active, sort_order')
      .eq('club_slug', clubSlug)
      .order('sort_order', { ascending: true })
      .order('member_name', { ascending: true });

    if (!error && Array.isArray(data)) {
      if (data.length > 0) {
        const members: ClubMember[] = data.map((row, idx) => {
          const grade = normalizeGradeLabel(row.club_grade);
          return {
            id: `${clubSlug}::${row.member_name}`,
            name: String(row.member_name),
            grade,
            gradeNum: typeof row.grade_num === 'number' ? row.grade_num : gradeLabelToNum(grade),
            active: row.is_active !== false,
            ...(idx >= 0 ? {} : {}),
          };
        });
        return { rosterDbConnected: true, source: 'v2_db', members };
      }

      // 테이블은 존재하지만 해당 클럽 데이터가 아직 비어 있는 경우:
      // 대덕밸리라면 기존 `pingpong.players`에서 읽기 전용으로 1회 가져와 `club_roster`에 자동 시드
      if (clubSlug === 'daedeok-valley') {
        const legacy = await readLegacyDaedeokPlayers();
        if (legacy.length > 0) {
          void seedClubRosterToDb(clubSlug, legacy);
          return { rosterDbConnected: true, source: 'legacy_readonly', members: legacy };
        }
      }

      return { rosterDbConnected: true, source: 'v2_db', members: [] };
    }
  } catch {
    // ignore -> fallback
  }

  // 2. `pingpong_v2.club_roster` 테이블이 아직 미생성인 경우에도 대덕밸리는 실회원 읽기 전용 로드
  if (clubSlug === 'daedeok-valley') {
    const legacy = await readLegacyDaedeokPlayers();
    if (legacy.length > 0) {
      return { rosterDbConnected: false, source: 'legacy_readonly', members: legacy };
    }
  }

  return { rosterDbConnected: false, source: 'none', members: [] };
}

/** 기존 대덕밸리 운영 테이블(`pingpong.players`) 100% 읽기 전용 조회 */
async function readLegacyDaedeokPlayers(): Promise<ClubMember[]> {
  try {
    const { data, error } = await sbLegacyReadOnly
      .from('players')
      .select('name, grade, active, sort_order')
      .order('sort_order', { ascending: true });

    if (error || !Array.isArray(data)) return [];
    const seen = new Set<string>();
    const out: ClubMember[] = [];
    for (const row of data) {
      const nm = String(row.name ?? '').trim();
      if (!nm || seen.has(nm)) continue;
      seen.add(nm);
      const grade = normalizeGradeLabel(row.grade);
      out.push({
        id: `daedeok-valley::${nm}`,
        name: nm,
        grade,
        gradeNum: gradeLabelToNum(grade),
        active: row.active !== false,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function seedClubRosterToDb(clubSlug: string, members: ClubMember[]): Promise<void> {
  if (members.length === 0) return;
  try {
    const rows = members.map((m, idx) => ({
      club_slug: clubSlug,
      member_name: m.name,
      club_grade: m.grade,
      grade_num: m.gradeNum,
      is_active: m.active,
      sort_order: idx + 1,
    }));
    await sbV2.from('club_roster').upsert(rows, { onConflict: 'club_slug,member_name' });
  } catch {
    // ignore
  }
}

/** 단일 회원 추가 / 부수 변경 / 활동·휴면 전환 UPSERT (`pingpong_v2.club_roster` 전용) */
export async function upsertClubRosterMember(
  clubSlug: string,
  member: ClubMember,
  sortOrder = 999
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await sbV2.from('club_roster').upsert(
      {
        club_slug: clubSlug,
        member_name: member.name,
        club_grade: member.grade,
        grade_num: member.gradeNum,
        is_active: member.active,
        sort_order: sortOrder,
      },
      { onConflict: 'club_slug,member_name' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'network error' };
  }
}

/** 단일 회원 영구 삭제 (`pingpong_v2.club_roster` 전용, 해당 클럽만 삭제) */
export async function deleteClubRosterMember(
  clubSlug: string,
  memberName: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await sbV2
      .from('club_roster')
      .delete()
      .eq('club_slug', clubSlug)
      .eq('member_name', memberName);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'network error' };
  }
}
