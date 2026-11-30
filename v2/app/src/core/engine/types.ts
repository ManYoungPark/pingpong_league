// v2/app/src/core/engine/types.ts
// 오픈대회 & 동호회 리그 공용 데이터 타입 정의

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
  s1: number; // entry1 세트 승수 (결승 공동우승 시 99)
  s2: number; // entry2 세트 승수 (결승 공동우승 시 99)
}

export const CO_CHAMPION_SCORE = 99;

export function isCoChampionScore(sc?: GroupMatchScore | null): boolean {
  return Boolean(sc && sc.s1 === CO_CHAMPION_SCORE && sc.s2 === CO_CHAMPION_SCORE);
}

export type TieBreakReason = 'H2H' | 'DIFF' | 'SF' | 'TIE';

export interface TieBreakTableRow {
  entryId: string;
  name: string;
  h2h: number;
  subFor: number;
  subAgainst: number;
  subDiff: number;
}

export interface TieBreakMatchLog {
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  aScore: number;
  bScore: number;
  winnerId: string | null;
}

export interface TieBreakRoundLog {
  pts: number;
  members: { id: string; name: string }[];
  rule: TieBreakReason;
  table: TieBreakTableRow[];
  matches: TieBreakMatchLog[];
  note: string;
}

export interface StandingExplanation {
  entryId: string;
  name: string;
  recordText: string;
  rank: number | null;
  badge: TieBreakReason | null;
  summary: string;
  decision: {
    rule: TieBreakReason;
    text: string;
  } | null;
  rounds: TieBreakRoundLog[];
}

export interface GroupTieGroup {
  tieKey: string;
  baseRank: number;
  members: { id: string; name: string }[];
}

export interface GroupStanding {
  entry: RawEntry;
  played: number;
  wins: number;
  losses: number;
  setsWon: number;
  setsLost: number;
  setDiff: number;
  rank: number | null; // 1, 2, 3... (수동 확정 포함 최종 순위)
  qualified: boolean;  // 본선 진출 여부
  // index.html 동률 판정(타이브레이크) 확장 메타데이터
  autoRank?: number | null;
  tieReason?: TieBreakReason | null;
  isTie?: boolean;
  isManualRank?: boolean;
  tieKey?: string | null;
  tieMembers?: { id: string; name: string }[] | null;
  tieBaseRank?: number | null;
  rankLabel?: string;
  explain?: StandingExplanation;
}

export interface GroupMatchPair {
  matchKey: string; // `${groupNo}:${idx1}-${idx2}`
  e1: RawEntry;
  e2: RawEntry;
}

export interface BracketSlot {
  label: string;          // 예: '1조 1위', '7조 2위', 'BYE'
  isBye: boolean;
  entry: RawEntry | null; // 예선 완료 시 실제 선수 객체, 미확정 시 null
  groupNo?: number;
  groupRank?: 1 | 2;
}

export interface BracketMatch {
  matchId: string;        // 예: 'R1-1', 'R2-1'
  roundIndex: number;     // 0 = 첫 라운드 (128강/64강/32강 등)
  roundName: string;      // '128강', '64강', '32강', '16강', '8강', '4강', '결승'
  matchNo: number;
  slot1: BracketSlot;
  slot2: BracketSlot;
  score?: GroupMatchScore;
  winner?: BracketSlot;
  isCoChampion?: boolean;
}

export interface BracketRound {
  roundName: string;
  matches: BracketMatch[];
}

export type PlacementRank = '우승' | '준우승' | '4강' | '8강' | `${number}강`;

export interface PodiumSummary {
  champion: RawEntry | null;
  coChampions?: RawEntry[];
  runnerUp: RawEntry | null;
  semis: RawEntry[];
  quarters: RawEntry[];
}
