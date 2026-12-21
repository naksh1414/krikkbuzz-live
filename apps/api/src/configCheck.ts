const weak = (v: string | undefined) => !v || v.length < 16 || v === 'change-me';

export function checkSecrets(env: Record<string, string | undefined>): void {
  if (env.NODE_ENV !== 'test' && weak(env.JWT_SECRET)) throw new Error('JWT_SECRET must be at least 16 chars and not "change-me"');
  if (env.NODE_ENV === 'production' && weak(env.ADMIN_PASSWORD)) throw new Error('ADMIN_PASSWORD must be at least 16 chars and not "change-me" in production');
}
