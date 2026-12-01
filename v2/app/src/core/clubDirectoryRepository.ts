// v2/app/src/core/clubDirectoryRepository.ts
// 전국 멀티 동호회 디렉토리 · 가입 신청 · 최고 관리자 승인 · 동호회별 전용 PIN 관리 리포지토리
// (`pingpong_v2.club_directory` 연동 + 미생성/오프라인 환경 graceful fallback)

import { sbV2 } from './supabase';

export type ClubApprovalStatus = 'pending' | 'active' | 'rejected' | 'suspended';

export interface ClubDirectoryEntry {
  slug: string;
  name: string;
  region: string;
  home_gym: string;
  intro: string;
  president_name: string;
  vice_president_name: string;
  director_name: string;
  contact_phone: string;
  officer_pin: string;
  status: ClubApprovalStatus;
  admin_memo: string;
  approved_at: string | null;
  created_at: string;
}

export interface ClubApplicationInput {
  slug: string;
  name: string;
  region: string;
  home_gym: string;
  intro: string;
  president_name: string;
  vice_president_name: string;
  director_name: string;
  contact_phone: string;
  officer_pin: string;
}

const LOCAL_FALLBACK_KEY = 'pingpong_v2_club_directory_fallback';

export const DEFAULT_SEED_CLUBS: ClubDirectoryEntry[] = [
  {
    slug: 'daedeok-valley',
    name: '대덕밸리 탁구동호회',
    region: '대전 유성구',
    home_gym: '대덕밸리 탁구장',
    intro: '매주 금요일 정기 금요리그 · 월례대회 운영',
    president_name: '회장',
    vice_president_name: '부회장',
    director_name: '경기이사',
    contact_phone: '',
    officer_pin: '1111',
    status: 'active',
    admin_memo: '',
    approved_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  },
];

function loadLocalFallback(): ClubDirectoryEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ClubDirectoryEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_SEED_CLUBS;
}

function saveLocalFallback(list: ClubDirectoryEntry[]) {
  try {
    localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/** 슬러그 정규화 (영문 소문자 · 숫자 · 하이픈만 허용) */
export function normalizeClubSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

/** 승인(`active`)된 전국 동호회 목록 조회 */
export async function listActiveClubs(): Promise<{
  dbConnected: boolean;
  clubs: ClubDirectoryEntry[];
}> {
  try {
    const { data, error } = await sbV2
      .from('club_directory')
      .select('*')
      .eq('status', 'active')
      .order('approved_at', { ascending: false })
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      return { dbConnected: true, clubs: data as ClubDirectoryEntry[] };
    }
  } catch {
    // fallback
  }
  const local = loadLocalFallback().filter((c) => c.status === 'active');
  return { dbConnected: false, clubs: local };
}

/** 최고 관리자용: 전체 동호회(승인대기 · 운영중 · 반려/정지) 조회 */
export async function listAllClubsForAdmin(): Promise<{
  dbConnected: boolean;
  clubs: ClubDirectoryEntry[];
}> {
  try {
    const { data, error } = await sbV2
      .from('club_directory')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      return { dbConnected: true, clubs: data as ClubDirectoryEntry[] };
    }
  } catch {
    // fallback
  }
  return { dbConnected: false, clubs: loadLocalFallback() };
}

/** 특정 동호회 단건 조회 (보드 진입 시 동호회명 · 전용 PIN · 승인상태 확인용) */
export async function getClubBySlug(slug: string): Promise<{
  dbConnected: boolean;
  club: ClubDirectoryEntry | null;
}> {
  try {
    const { data, error } = await sbV2
      .from('club_directory')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (!error) {
      return { dbConnected: true, club: (data as ClubDirectoryEntry | null) || null };
    }
  } catch {
    // fallback
  }
  const found = loadLocalFallback().find((c) => c.slug === slug) || null;
  return { dbConnected: false, club: found };
}

/** 신규 동호회 가입 신청 (status = 'pending') */
export async function submitClubApplication(
  input: ClubApplicationInput
): Promise<{ ok: boolean; dbConnected: boolean; error?: string }> {
  const cleanSlug = normalizeClubSlug(input.slug);
  if (!cleanSlug || cleanSlug.length < 3) {
    return { ok: false, dbConnected: false, error: '접속 주소(영문 슬러그)를 3자 이상 입력해 주세요.' };
  }
  if (!input.name.trim()) {
    return { ok: false, dbConnected: false, error: '동호회명을 입력해 주세요.' };
  }
  if (!input.region.trim()) {
    return { ok: false, dbConnected: false, error: '활동지역을 입력해 주세요.' };
  }
  const pin = input.officer_pin.trim();
  if (!/^\d{4,6}$/.test(pin)) {
    return { ok: false, dbConnected: false, error: '임원 PIN은 숫자 4~6자리로 입력해 주세요.' };
  }

  const row = {
    slug: cleanSlug,
    name: input.name.trim(),
    region: input.region.trim(),
    home_gym: input.home_gym.trim(),
    intro: input.intro.trim(),
    president_name: input.president_name.trim(),
    vice_president_name: input.vice_president_name.trim(),
    director_name: input.director_name.trim(),
    contact_phone: input.contact_phone.trim(),
    officer_pin: pin,
    status: 'pending' as ClubApprovalStatus,
    admin_memo: '',
  };

  try {
    // 중복 슬러그 체크
    const { data: existing, error: chkErr } = await sbV2
      .from('club_directory')
      .select('slug')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (!chkErr) {
      if (existing) {
        return {
          ok: false,
          dbConnected: true,
          error: `이미 사용 중인 접속 주소('${cleanSlug}')입니다. 다른 영문 주소를 입력해 주세요.`,
        };
      }
      const { error } = await sbV2.from('club_directory').insert(row);
      if (error) return { ok: false, dbConnected: true, error: error.message };
      return { ok: true, dbConnected: true };
    }
  } catch {
    // fallback
  }

  // 로컬 fallback 저장
  const local = loadLocalFallback();
  if (local.some((c) => c.slug === cleanSlug)) {
    return { ok: false, dbConnected: false, error: `이미 사용 중인 접속 주소('${cleanSlug}')입니다.` };
  }
  const now = new Date().toISOString();
  saveLocalFallback([{ ...row, approved_at: null, created_at: now }, ...local]);
  return { ok: true, dbConnected: false };
}

/** 최고 관리자: 승인 / 반려 / 정지 / 임원 PIN 변경 */
export async function updateClubApproval(
  slug: string,
  patch: {
    status?: ClubApprovalStatus;
    officer_pin?: string;
    admin_memo?: string;
  }
): Promise<{ ok: boolean; dbConnected: boolean; error?: string }> {
  const updateObj: Record<string, unknown> = { ...patch };
  if (patch.status === 'active') {
    updateObj.approved_at = new Date().toISOString();
  }

  try {
    const { error } = await sbV2.from('club_directory').update(updateObj).eq('slug', slug);
    if (!error) return { ok: true, dbConnected: true };
  } catch {
    // fallback
  }

  const local = loadLocalFallback();
  const next = local.map((c) =>
    c.slug === slug
      ? {
          ...c,
          ...(patch.status ? { status: patch.status } : {}),
          ...(patch.officer_pin ? { officer_pin: patch.officer_pin } : {}),
          ...(patch.admin_memo !== undefined ? { admin_memo: patch.admin_memo } : {}),
          ...(patch.status === 'active' ? { approved_at: new Date().toISOString() } : {}),
        }
      : c
  );
  saveLocalFallback(next);
  return { ok: true, dbConnected: false };
}
