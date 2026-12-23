import path from 'node:path';
import type { NextConfig } from 'next';

const API = process.env.API_URL ?? 'http://localhost:4000';
const MATCH = process.env.MATCH_URL ?? 'http://localhost:3001';
const PLAY = process.env.PLAY_URL ?? 'http://localhost:3002';

const config: NextConfig = {
  output: 'standalone',
  devIndicators: false,
  outputFileTracingRoot: path.resolve(process.cwd(), '../..'),
  transpilePackages: ['@krik/shared', '@krik/design'],
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${API}/api/:path*` },
      { source: '/ws', destination: `${API}/ws` },
      { source: '/match', destination: `${MATCH}/match` },
      { source: '/match/:path*', destination: `${MATCH}/match/:path*` },
      { source: '/play', destination: `${PLAY}/play` },
      { source: '/play/:path*', destination: `${PLAY}/play/:path*` },
    ];
  },
};
export default config;
