const NUM = /\d+(?:\.\d+)?/g;
const ORDINAL = /\b\d+(?:st|nd|rd|th)\b/gi;

const tokens = (s: string) => s.replace(/(\d),(?=\d{3}\b)/g, '$1').match(NUM) ?? [];

// shortcut: spelled-out numbers ("forty") are not checked; prompts ask for digits, upgrade if models drift
export function numbersGrounded(answer: string, data: unknown): boolean {
  const known = new Set(tokens(JSON.stringify(data) ?? ''));
  return tokens(answer.replace(ORDINAL, '')).every((t) => known.has(t));
}
