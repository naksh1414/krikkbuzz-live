export interface LLMProvider {
  complete(o: { system: string; user: string; json?: boolean; timeoutMs?: number }): Promise<string>;
}
