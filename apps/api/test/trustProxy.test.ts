import { describe, expect, it } from 'vitest';
import { clientIp, trustProxyHops } from '../src/common/trustProxy.js';

describe('trust proxy hops', () => {
  it('defaults to 1 and rejects junk', () => {
    expect(trustProxyHops({})).toBe(1);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: '2' })).toBe(2);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: 'x' })).toBe(1);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: '-1' })).toBe(1);
  });
  it('1 hop: rightmost forwarded address, as before', () => {
    expect(clientIp('9.9.9.9, 8.8.8.8', '10.0.0.1', 1)).toBe('8.8.8.8');
    expect(clientIp(undefined, '10.0.0.1', 1)).toBe('10.0.0.1');
    expect(clientIp('', '10.0.0.1', 1)).toBe('10.0.0.1');
  });
  it('2 hops: skips the edge, spoofed leftmost entries are ignored', () => {
    expect(clientIp('6.6.6.6, 9.9.9.9, 8.8.8.8', '127.0.0.1', 2)).toBe('9.9.9.9');
    expect(clientIp('9.9.9.9', '127.0.0.1', 2)).toBe('9.9.9.9');
  });
  it('0 hops: the peer', () => { expect(clientIp('1.1.1.1', '10.0.0.1', 0)).toBe('10.0.0.1'); });
});
