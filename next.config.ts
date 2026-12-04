import type { NextConfig } from 'next';

const config: NextConfig = {
  // Server mode: restaurants are added from the admin without a rebuild.
  // Menu data is cached with `use cache` and refreshed by tag when it changes.
  cacheComponents: true,
  partialPrefetching: true,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  // Dish photos are resized in the browser to well under 2 MB before upload; the action
  // checks again. The default 1 MB limit would refuse some of them.
  experimental: { serverActions: { bodySizeLimit: '3mb' } },
  // Local network preview on the owner's development machine.
  allowedDevOrigins: ['192.168.31.64'],
};

export default config;
