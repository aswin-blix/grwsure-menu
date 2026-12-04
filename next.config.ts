import type { NextConfig } from 'next';

const config: NextConfig = {
  // Server mode: restaurants are added from the admin without a rebuild.
  // Menu data is cached with `use cache` and refreshed by tag when it changes.
  cacheComponents: true,
  partialPrefetching: true,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  // Local network preview on the owner's development machine.
  allowedDevOrigins: ['192.168.31.64'],
};

export default config;
