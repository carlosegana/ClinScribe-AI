import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV === 'development';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  agentRules: false,

  // The Python API runs on its own port in development. Vercel serves api/*.py in production.
  async rewrites() {
    return dev ? [{ source: '/api/:path*', destination: 'http://127.0.0.1:8000/api/:path*' }] : [];
  },
  async redirects() {
    return [{ source: '/record', destination: '/product', permanent: false }];
  },
  // Long recordings take more than the default 30 seconds to transcribe
  experimental: { proxyTimeout: 120_000, agentUpgrade: false },
};

export default nextConfig;
