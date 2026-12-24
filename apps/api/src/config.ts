import { checkSecrets } from './configCheck.js';

const need = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};

checkSecrets(process.env);

export const config = {
  databaseUrl: need('DATABASE_URL'),
  jwtSecret: need('JWT_SECRET'),
  adminEmail: need('ADMIN_EMAIL'),
  adminPassword: need('ADMIN_PASSWORD'),
  llmProvider: process.env.LLM_PROVIDER ?? 'groq',
  groqApiKey: process.env.GROQ_API_KEY ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  openrouterApiKey: process.env.OPENROUTER_API_KEY ?? '',
  tickMs: Number(process.env.TICK_MS ?? 3000),
  overBreakMs: Number(process.env.OVER_BREAK_MS ?? 30000),
  inningsBreakMs: Number(process.env.INNINGS_BREAK_MS ?? process.env.OVER_BREAK_MS ?? 30000),
  // the extra live matches only; demo keeps OVER_BREAK_MS so it stays a ball per TICK_MS
  liveBreakMs: Number(process.env.LIVE_BREAK_MS ?? 30000),
  // pause between a finished live match and the next one; demo never pauses
  resultPauseMs: Number(process.env.RESULT_PAUSE_MS ?? process.env.LIVE_BREAK_MS ?? 30000),
  authIpRatePerMin: Number(process.env.AUTH_IP_RATE_PER_MIN ?? 600),
  // generous per-IP limits: many real users can share one NAT or proxy address
  askRatePerMin: Number(process.env.ASK_RATE_PER_MIN ?? 6),
  askIpRatePerMin: Number(process.env.ASK_IP_RATE_PER_MIN ?? 120),
  predictRatePerMin: Number(process.env.PREDICT_RATE_PER_MIN ?? 30),
  simulateRatePerMin: Number(process.env.SIMULATE_RATE_PER_MIN ?? 30),
  apiIpRatePerMin: Number(process.env.API_IP_RATE_PER_MIN ?? 1200),
  wsMaxPerIp: Number(process.env.WS_MAX_PER_IP ?? 300),
  port: Number(process.env.PORT ?? 4000),
};
