import type { LLMProvider } from '../ai/provider.js';
import { HttpError } from '../errors.js';
import type { Broadcaster } from '../ports.js';
import type { AuthUser } from '../auth/middleware.js';
import { moderate } from './moderation.js';
import { check, type Limiter } from './rateLimit.js';
import * as repo from './repository.js';

export type BlockedChat = { at: string; matchId: string; reason?: string; text: string };

export class ChatService {
  /** blocked attempts since boot; text cut to 60 chars so the dashboard never shows a full message */
  blocked = { count: 0, recent: [] as BlockedChat[] };

  constructor(private out: Broadcaster, private limiter: Limiter, private llm?: LLMProvider) {}

  async post(user: AuthUser, matchId: string, text: string): Promise<repo.ChatMessage> {
    // limiter first: blocked or spammy attempts must not cost an LLM call
    check(this.limiter, `chat:${user.id}`);
    const verdict = await moderate(text, this.llm);
    if (!verdict.ok) {
      this.blocked.count++;
      this.blocked.recent = [{ at: new Date().toISOString(), matchId, reason: verdict.reason, text: text.slice(0, 60) }, ...this.blocked.recent].slice(0, 20);
      throw new HttpError(422, { error: 'blocked' });
    }
    const msg = await repo.insertMessage(matchId, user.id, user.name, text);
    this.out.broadcast(matchId, { type: 'chat', ...msg });
    return msg;
  }

  recent = repo.recentMessages;
}
