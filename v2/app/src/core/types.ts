export type TournamentType = 'club_league' | 'open_tournament';
export type TournamentStatus = 'draft' | 'open' | 'live' | 'finished';
export type EventType = 'singles' | 'doubles' | 'mixed' | 'team';
export type ScreeningFlag = 'green' | 'yellow' | 'red';
export type CourtStatus = 'free' | 'calling' | 'playing' | 'maintenance';
export type MatchStatus = 'waiting' | 'calling' | 'playing' | 'pending_confirm' | 'done' | 'bye';

export interface RegionGrade {
  region: string;
  gradeLabel: string;
  gradeNum: number;
  source: 'self' | 'association' | 'club_vouched' | 'auto_promoted';
}

export interface PlayerRecord {
  id: string;
  name: string;
  birthYear?: number;
  phoneLast4?: string;
  clubName: string;
  clubGrade?: string;          // 동호회 전용 자체 부수 (무인증)
  regionGrades: RegionGrade[]; // 오픈대회 1:N 다중 지역 부수 (예: 서울 5부 + 구미 4부)
  openElo: number;
  openTitles: number;
  winRate: string;
  liveStatus: 'calling' | 'playing' | 'waiting' | 'eliminated';
  currentEvent: string;
  tableNo?: number;
  nextMatch: string;
  handicap: string;
  entries: string[];
}

export interface TournamentRecord {
  id: string;
  title: string;
  type: TournamentType;
  region: string;
  location: string;
  matchDate: string;
  status: TournamentStatus;
  participants: number;
  maxParticipants?: number;
  tablesCount: number;
  tablesActive: number;
  progressPct: number;
  progressLabel: string;
  summaryText?: string;
}

export interface MatchRecord {
  id: string;
  tournamentId: string;
  eventType: EventType;
  roundLabel: string;
  tableNo?: number;
  p1Name: string;
  p1Sub: string;
  p2Name: string;
  p2Sub: string;
  handicapText: string;
  scoreSummary: string;
  setScores?: string;
  winnerSide?: 1 | 2;
  status: MatchStatus;
  proofUploaded?: boolean;
}

export interface CourtRecord {
  tableNo: number;
  status: CourtStatus;
  matchLabel: string;
  elapsed: string;
}

export interface AdminEntryRecord {
  id: string;
  playerName: string;
  birthYear?: number;
  displayTeamName: string;
  appliedRegion: string;
  appliedGrade: string;
  otherGrades: string[];
  paymentStatus: 'paid' | 'unpaid' | 'free';
  screeningFlag: ScreeningFlag;
  screeningNote: string;
}

export interface PendingScoresheet {
  id: string;
  matchId: string;
  tableNo: number;
  matchTitle: string;
  parsedSets: string;
  parsedFinal: string;
  omrMatched: boolean;
  signaturesOk: boolean;
  uploadedAt: string;
  status: 'pending' | 'confirmed' | 'rejected';
}
