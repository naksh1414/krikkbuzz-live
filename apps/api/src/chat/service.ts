import type { LLMProvider } from '../ai/provider.js';
import { HttpError } from '../errors.js';
import type { Broadcaster } from '../ports.js';
import type { AuthUser } from '../auth/middleware.js';
import { moderate } from './moderation.js';
import { check, type Limiter } from './rateLimit.js';
import * as repo from './repository.js';

export class ChatService {
  constructor(private out: Broadcaster, private limiter: Limiter, private llm?: LLMProvider) {}

  async post(user: AuthUser, matchId: string, text: string): Promise<repo.ChatMessage> {
    // limiter first: blocked or spammy attempts must not cost an LLM call
    check(this.limiter, `chat:${user.id}`);
    if (!(await moderate(text, this.llm)).ok) throw new HttpError(422, { error: 'blocked' });
    const msg = await repo.insertMessage(matchId, user.id, user.name, text);
    this.out.broadcast(matchId, { type: 'chat', ...msg });
    return msg;
  }

  recent = repo.recentMessages;
}
