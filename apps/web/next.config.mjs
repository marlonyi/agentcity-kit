/** Static export (out/) served by the engine/cli. */
// AGENTCITY_DEMO_BUILD=1: standalone demo with relative asset paths, written to out-demo/.
const demo = process.env.AGENTCITY_DEMO_BUILD === '1';
const nextConfig = {
  output: 'export',
  ...(demo ? { assetPrefix: './', distDir: 'out-demo', env: { NEXT_PUBLIC_AGENTCITY_DEMO: '1' } } : {}),
  trailingSlash: true,
  images: { unoptimized: true },
  eslint: { ignoreDuringBuilds: true },
  reactStrictMode: true,
};
export default nextConfig;
