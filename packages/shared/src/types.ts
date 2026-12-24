export type Ball = {
  matchId: string; seq: number; cycle: number; innings: 1 | 2; over: number; ballInOver: number;
  legal: boolean; runsBat: number; extras: number;
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  wicket: boolean; batter: string; nonStriker?: string | null; bowler: string; commentary: string | null;
};
export type Bucket = '0-5' | '6-10' | '11+';
export type Role = 'fan' | 'admin';
export type User = { id: number; email: string; name: string; role: Role };
export type AuthResult = { token: string; user: User };
export type MatchScore = { runs: number; wickets: number; legalBalls: number; overs: string; runRate: number };
export type InningsScore = { innings: number; runs: number; wickets: number; overs: string };
export type MatchSummary = {
  id: string; title: string; status: 'live' | 'completed' | string; score: MatchScore | null;
  result?: string | null; startedAt?: string | null; innings?: InningsScore[];
  teams?: { a: { name: string; code: string }; b: { name: string; code: string } };
};
export type ChatMsg = { id: number; user: { id: number; name: string }; text: string; at: string };
export type Row = { userId: number; name: string; points: number };
export type Prediction = { id?: number; cycle?: number; innings: 1 | 2; over: number; bucket: Bucket }; // cycle: the match on a live id it belongs to
export type SocketStatus = 'connecting' | 'live' | 'reconnecting';
/** reason 'match_end': the result pause before the next match on this id */
export type OverBreak = { cycle: number; innings: number; over: number; until: string; durationMs: number; reason?: 'match_end' };
/** at: client time it arrived */
export type MatchEnd = { matchId: string; cycle: number; result: string; winner: 'a' | 'b' | null; archivedId: string; at: number };
export type MatchState = {
  balls: Ball[]; commentary: Record<number, string>; chat: ChatMsg[]; leaderboard: Row[];
  brk?: OverBreak | null; end?: MatchEnd | null;
};

export type NewsItem = { id: number | string; title: string; summary: string; url: string; source: string; publishedAt: string };
export type NewsFeed = { items: NewsItem[]; source: 'live' | 'sample' };

export type Side = 'a' | 'b';
export type PlayerRole = 'batter' | 'bowler' | 'all-rounder' | 'wicketkeeper';
export type Player = { order: number; name: string; role: PlayerRole; captain: boolean };
export type Team = { name: string; code: string; players: Player[] };
export type MatchDetail = {
  id: string; title: string; status: 'live' | 'completed' | string; result: string | null; startedAt: string | null;
  teams: { a: Team; b: Team }; battingFirst: Side; innings: (InningsScore & { battingTeam: Side })[];
};
export type BatLine = {
  name: string; order: number; status: 'not out' | 'out' | 'did not bat'; runs: number; balls: number;
  fours: number; sixes: number; sr: number; dismissal?: string;
};
export type BowlLine = { name: string; overs: string; maidens: number; runs: number; wickets: number; econ: number };
export type FallOfWicket = { wicket: number; score: number; batter: string; over: string };
export type InningsCard = {
  innings: number; battingTeam: Side; batting: BatLine[];
  extras: { wides: number; noBalls: number; byes: number; legByes: number; total: number };
  total: { runs: number; wickets: number; overs: string; runRate: number };
  bowling: BowlLine[]; fallOfWickets: FallOfWicket[]; didNotBat: string[];
};
export type FullScorecard = { innings: InningsCard[] };

export type InningsSummary = { cycle: number; innings: number; text: string; highlights: string[] };
