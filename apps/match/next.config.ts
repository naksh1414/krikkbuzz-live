import path from 'node:path';
import type { NextConfig } from 'next';

const API = process.env.API_URL ?? 'http://localhost:4000';

// Standalone dev: proxy api so the zone also runs without the shell or Caddy in front.
const config: NextConfig = {
  basePath: '/match',
  output: 'standalone',
  devIndicators: false,
  outputFileTracingRoot: path.resolve(process.cwd(), '../..'),
  transpilePackages: ['@krik/shared', '@krik/design'],
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${API}/api/:path*`, basePath: false },
      { source: '/ws', destination: `${API}/ws`, basePath: false },
    ];
  },
};
export default config;
