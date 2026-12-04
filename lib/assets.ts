// Inlined by Next.js at build time; empty for localhost and root-domain hosting.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
export function assetPath(path: string): string {
  // Full addresses (dish photos in storage) are used as they are.
  return /^https?:\/\//.test(path) ? path : basePath + path;
}
