export type Ball = {
  matchId: string; seq: number; cycle: number; innings: 1 | 2; over: number; ballInOver: number;
  legal: boolean; runsBat: number; extras: number;
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  wicket: boolean; batter: string; nonStriker: string | null; bowler: string; commentary: string | null;
};
