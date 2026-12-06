import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@meridian/core'],
  serverExternalPackages: ['pg'],
  async rewrites() {
    // Only proxy to an external backend gateway when explicitly configured.
    // On Vercel (default), Next.js serves the built-in App Router /api/* route handlers directly.
    const apiBase = process.env.INTERNAL_API_URL;
    if (!apiBase) return [];
    return [
      {
        source: '/api/:path*',
        destination: `${apiBase}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
