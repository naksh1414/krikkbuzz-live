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
};
export type ChatMsg = { id: number; user: { id: number; name: string }; text: string; at: string };
export type Row = { userId: number; name: string; points: number };
export type Prediction = { id?: number; innings: 1 | 2; over: number; bucket: Bucket };
export type SocketStatus = 'connecting' | 'live' | 'reconnecting';
export type MatchState = {
  balls: Ball[]; commentary: Record<number, string>; chat: ChatMsg[]; leaderboard: Row[];
};

export type NewsItem = { id: number | string; title: string; summary: string; url: string; source: string; publishedAt: string };
export type NewsFeed = { items: NewsItem[]; source: 'live' | 'sample' };
