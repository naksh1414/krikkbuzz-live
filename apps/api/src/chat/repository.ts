import { pool } from '../db/pool.js';

export type ChatMessage = { id: number; user: { id: number; name: string }; text: string; at: string };
const map = (r: { id: number; user_id: number; name: string; text: string; created_at: Date }): ChatMessage => ({
  id: r.id, user: { id: r.user_id, name: r.name }, text: r.text, at: r.created_at.toISOString(),
});

export async function insertMessage(matchId: string, userId: number, name: string, text: string): Promise<ChatMessage> {
  const { rows } = await pool.query(
    'INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1,$2,$3) RETURNING id, user_id, text, created_at', [matchId, userId, text]);
  return map({ ...rows[0], name });
}

export async function recentMessages(matchId: string, limit: number): Promise<ChatMessage[]> {
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT m.id, m.user_id, u.name, m.text, m.created_at FROM chat_messages m JOIN users u ON u.id=m.user_id
       WHERE m.match_id=$1 ORDER BY m.id DESC LIMIT $2) t ORDER BY id`, [matchId, limit]);
  return rows.map(map);
}
