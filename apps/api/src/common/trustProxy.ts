// Proxy hops in front of the api (env TRUST_PROXY_HOPS, default 1). Render: edge + Caddy = 2.
export const trustProxyHops = (env: Record<string, string | undefined> = process.env): number => {
  const n = Number(env.TRUST_PROXY_HOPS ?? 1);
  return Number.isInteger(n) && n >= 0 ? n : 1;
};

// same rule as express 'trust proxy' <hops>: skip that many addresses from the right of [...x-forwarded-for, peer]
export const clientIp = (xff: string | undefined, peer: string | undefined, hops: number): string => {
  const addrs = [...String(xff ?? '').split(',').map((a) => a.trim()).filter(Boolean), peer ?? ''];
  return addrs[addrs.length - 1 - hops] ?? addrs[0]!;
};
