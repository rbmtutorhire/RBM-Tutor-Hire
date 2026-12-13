import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    API_ORIGIN: process.env.API_ORIGIN ?? 'http://localhost:3000',
  },
};

export default nextConfig;
