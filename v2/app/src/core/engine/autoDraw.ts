// v2/app/src/core/engine/autoDraw.ts
// 관리자 대회 개설 + 자유 부문명(상위/하위, 특산물명 등) + 같은 동호회 회피 3인 1조 자동 조편성 엔진

import type {
  DaejeonTournamentDataset,
  RawDivision,
  RawEntry,
  RawGroup,
  RosterMember,
} from './types';

export type BuilderEventType = 'singles' | 'doubles' | 'team';
export type BuilderGender = '남' | '여' | '혼성';

export interface CustomDivisionConfig {
  id: string;
  eventType: BuilderEventType;
  gender: BuilderGender;
  name: string;             // 자유 명칭: 예) '사과부 (1~3부)', '남자 상위부', '4인 단체전'
  gradeRange: string;       // 허용 부수: 예) '선수~3부', '4~5부', '6부~새롬'
  teamSize: 3 | 4 | 5;      // 단체전 인원 (3인/4인/5인)
  teamFormat: '2S1D' | '3S' | '4S1D';
  groupSize: 3 | 4;         // 예선 조당 인원 (기본 3명 1조)
  entryFee: number;
  maxEntries: number;
}

export interface RegisteredApplicant {
  id: string;
  divisionId: string;
  name: string;             // 단식 선수명 / 복식 페어명('홍길동·김철수') / 단체전 팀명
  club: string;             // 소속 동호회명
  grade: string;            // 신청 부수 (예: '4부', '합 7부')
  roster?: RosterMember[];  // 단체전/복식 멤버 명단
}

export interface CustomTournamentDraft {
  title: string;
  matchDate: string;
  location: string;
  tournamentType: 'open_tournament' | 'club_league';
  tablesCount: number;
  divisions: CustomDivisionConfig[];
  applicants: RegisteredApplicant[];
}

export const CUSTOM_DATASET_STORAGE_KEY = 'pingpong_v2_custom_dataset';

export const TOURNAMENT_PRESETS: Record<
  'specialty' | 'upper_lower' | 'standard',
  { label: string; desc: string; title: string; divisions: CustomDivisionConfig[] }
> = {
  specialty: {
    label: '🍎 지역 특산물·자유 명명형',
    desc: '사과부·복숭아부·포도부 등 지역 특색 이름으로 자유롭게 구성',
    title: '제1회 충청 특산물배 오픈 탁구대회',
    divisions: [
      {
        id: 'cdiv-1',
        eventType: 'singles',
        gender: '남',
        name: '사과부 (선수~3부)',
        gradeRange: '선수~3부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 48,
      },
      {
        id: 'cdiv-2',
        eventType: 'singles',
        gender: '남',
        name: '복숭아부 (4~5부)',
        gradeRange: '4~5부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 64,
      },
      {
        id: 'cdiv-3',
        eventType: 'singles',
        gender: '여',
        name: '포도부 (여자 5~새롬부)',
        gradeRange: '5~새롬부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 48,
      },
      {
        id: 'cdiv-4',
        eventType: 'doubles',
        gender: '혼성',
        name: '혼합복식 (합 7부 이상)',
        gradeRange: '합 7부~',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 30000,
        maxEntries: 32,
      },
      {
        id: 'cdiv-5',
        eventType: 'team',
        gender: '남',
        name: '특산물 4인 단체전 (4~5부)',
        gradeRange: '4~5부',
        teamSize: 4,
        teamFormat: '4S1D',
        groupSize: 3,
        entryFee: 60000,
        maxEntries: 24,
      },
    ],
  },
  upper_lower: {
    label: '🏆 상위부·하위부 분할형',
    desc: '단식 상위부/하위부 + 복식 + 3인 단체전 구성',
    title: '2026 지역 오픈 상·하위부 탁구대회',
    divisions: [
      {
        id: 'cdiv-1',
        eventType: 'singles',
        gender: '남',
        name: '남자 단식 상위부 (선수~4부)',
        gradeRange: '선수~4부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 48,
      },
      {
        id: 'cdiv-2',
        eventType: 'singles',
        gender: '남',
        name: '남자 단식 하위부 (5~7부)',
        gradeRange: '5~7부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 64,
      },
      {
        id: 'cdiv-3',
        eventType: 'doubles',
        gender: '남',
        name: '남자 복식 (합 6부 이상)',
        gradeRange: '합 6부~',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 30000,
        maxEntries: 32,
      },
      {
        id: 'cdiv-4',
        eventType: 'team',
        gender: '남',
        name: '3인 단체전 (2단 1복)',
        gradeRange: '전 부수',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 50000,
        maxEntries: 24,
      },
    ],
  },
  standard: {
    label: '🏓 시·구 협회 표준형',
    desc: '남·여 부수별 개인단식 + 4인 단체전 표준 구성',
    title: '제15회 유성구청장배 생활체육 탁구대회',
    divisions: [
      {
        id: 'cdiv-1',
        eventType: 'singles',
        gender: '남',
        name: '개인단식 남자 3~4부',
        gradeRange: '3~4부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 48,
      },
      {
        id: 'cdiv-2',
        eventType: 'singles',
        gender: '남',
        name: '개인단식 남자 5부',
        gradeRange: '5부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 96,
      },
      {
        id: 'cdiv-3',
        eventType: 'singles',
        gender: '여',
        name: '개인단식 여자 5~6부',
        gradeRange: '5~6부',
        teamSize: 3,
        teamFormat: '2S1D',
        groupSize: 3,
        entryFee: 20000,
        maxEntries: 64,
      },
      {
        id: 'cdiv-4',
        eventType: 'team',
        gender: '남',
        name: '남자 4인 단체전 (4~5부)',
        gradeRange: '4~5부',
        teamSize: 4,
        teamFormat: '4S1D',
        groupSize: 3,
        entryFee: 60000,
        maxEntries: 24,
      },
    ],
  },
};

function parseGradeWeight(grade: string): number {
  if (!grade) return 5;
  if (grade.includes('선수') || grade.toUpperCase() === 'S') return 0;
  if (grade.includes('에이스')) return 0.5;
  if (grade.includes('희망') || grade.includes('새롬')) return 8;
  const m = grade.match(/\d+/);
  return m ? Number(m[0]) : 5;
}

/**
 * 부수 균등(스네이크) + 같은 동호회 회피 자동 조편성 (기본 3명 1조)
 */
export function autoAssignGroups(
  applicants: RegisteredApplicant[],
  groupSize: 3 | 4 = 3
): { groups: RawGroup[]; sameClubConflicts: number } {
  if (applicants.length === 0) return { groups: [], sameClubConflicts: 0 };

  const groupCount = Math.max(1, Math.round(applicants.length / groupSize));
  const buckets: RegisteredApplicant[][] = Array.from({ length: groupCount }, () => []);

  // 1) 부수순 정렬 (강한 선수부터 각 조에 스네이크 분산 -> 죽음의 조 방지!)
  const sorted = [...applicants].sort((a, b) => {
    const wa = parseGradeWeight(a.grade);
    const wb = parseGradeWeight(b.grade);
    if (wa !== wb) return wa - wb;
    return a.club.localeCompare(b.club, 'ko');
  });

  // 2) 스네이크 순서로 배치하되, 같은 동호회가 없는 조를 우선 선택
  sorted.forEach((app, idx) => {
    const tier = Math.floor(idx / groupCount);
    const baseOrder = Array.from({ length: groupCount }, (_, i) =>
      tier % 2 === 0 ? i : groupCount - 1 - i
    );
    const minLen = Math.min(...buckets.map((b) => b.length));
    const candidates = baseOrder.filter((gi) => buckets[gi].length <= minLen);

    const clubKey = app.club.trim();
    const noConflict = candidates.find(
      (gi) => !clubKey || !buckets[gi].some((m) => m.club.trim() === clubKey)
    );
    const chosen = noConflict !== undefined ? noConflict : candidates[0];
    buckets[chosen].push(app);
  });

  // 3) 같은 조 내 동호회 충돌 건수 집계
  let sameClubConflicts = 0;
  const groups: RawGroup[] = buckets
    .filter((b) => b.length > 0)
    .map((b, gi) => {
      const seen = new Set<string>();
      b.forEach((m) => {
        const k = m.club.trim();
        if (k && seen.has(k)) sameClubConflicts++;
        if (k) seen.add(k);
      });
      const entries: RawEntry[] = b.map((m) => ({
        id: m.id,
        name: m.name,
        club: m.club,
        grade: m.grade,
        roster: m.roster,
      }));
      return { groupNo: gi + 1, entries };
    });

  return { groups, sameClubConflicts };
}

/**
 * 개설된 대회 초안 + 접수 명단 -> TournamentBoard 공용 데이터셋으로 변환
 */
export function convertDraftToDataset(draft: CustomTournamentDraft): DaejeonTournamentDataset {
  const divisions: RawDivision[] = draft.divisions
    .map((cfg) => {
      const apps = draft.applicants.filter((a) => a.divisionId === cfg.id);
      const { groups } = autoAssignGroups(apps, cfg.groupSize);
      const mappedType: 'singles' | 'team' = cfg.eventType === 'team' ? 'team' : 'singles';
      const mappedGender: '남' | '여' = cfg.gender === '여' ? '여' : '남';
      const unit = cfg.eventType === 'team' ? '팀' : cfg.eventType === 'doubles' ? '조' : '명';
      return {
        id: cfg.id,
        eventType: mappedType,
        gender: mappedGender,
        title: `${cfg.name} (${apps.length}${unit})`,
        defaultGrade: cfg.gradeRange,
        groups,
      };
    })
    .filter((d) => d.groups.length > 0);

  return {
    tournamentTitle: draft.title || '새 탁구대회',
    matchDate: draft.matchDate || new Date().toISOString().slice(0, 10),
    location: draft.location || '체육관',
    divisions,
  };
}

const SAMPLE_CLUBS = [
  '대덕밸리클럽',
  '티키타카',
  '탄방TTC',
  '해피핑퐁',
  '정탁구클럽',
  '리더스탁구클럽',
  '시너지',
  '프렌즈탁구클럽',
  '어벤져스',
  '새로XIOM',
  'CF동우회',
  '으뜸탁구동호회',
];
const SAMPLE_NAMES = [
  '박만영', '박병재', '김형찬', '서상국', '김효영', '이우혁', '유영남', '이남일',
  '정하홍', '정운봉', '김태민', '이한준', '정점수', '이재성', '정연수', '박지영',
  '김서연', '최민수', '오장진', '백낙천', '류계열', '김경태', '이영기', '홍지완',
];

export function generateSampleApplicantsForDivision(
  div: CustomDivisionConfig,
  count = 18
): RegisteredApplicant[] {
  const list: RegisteredApplicant[] = [];
  const baseGrade = div.gradeRange.match(/\d부/)?.[0] || '4부';

  for (let i = 0; i < count; i++) {
    const club = SAMPLE_CLUBS[i % SAMPLE_CLUBS.length];
    const n1 = SAMPLE_NAMES[i % SAMPLE_NAMES.length];
    const n2 = SAMPLE_NAMES[(i + 7) % SAMPLE_NAMES.length];

    if (div.eventType === 'team') {
      const roster: RosterMember[] = Array.from({ length: div.teamSize }, (_, k) => ({
        name: SAMPLE_NAMES[(i * 2 + k) % SAMPLE_NAMES.length],
        grade: baseGrade,
      }));
      list.push({
        id: `${div.id}-app-${Date.now()}-${i}`,
        divisionId: div.id,
        name: `${club}${String.fromCharCode(65 + Math.floor(i / SAMPLE_CLUBS.length))}`,
        club,
        grade: baseGrade,
        roster,
      });
    } else if (div.eventType === 'doubles') {
      list.push({
        id: `${div.id}-app-${Date.now()}-${i}`,
        divisionId: div.id,
        name: `${n1}·${n2}`,
        club,
        grade: div.gradeRange || '합 7부',
        roster: [
          { name: n1, grade: baseGrade },
          { name: n2, grade: baseGrade },
        ],
      });
    } else {
      list.push({
        id: `${div.id}-app-${Date.now()}-${i}`,
        divisionId: div.id,
        name: i >= SAMPLE_NAMES.length ? `${n1}${i - SAMPLE_NAMES.length + 2}` : n1,
        club,
        grade: baseGrade,
      });
    }
  }
  return list;
}
