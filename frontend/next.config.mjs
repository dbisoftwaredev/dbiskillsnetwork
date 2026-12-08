/** @type {import('next').NextConfig} */
const apiOrigin = (process.env.API_ORIGIN || 'http://127.0.0.1:3001').replace(/\/+$/, '');
const config = {
  ...(process.env.NEXT_OUTPUT_STANDALONE === 'true' ? { output: 'standalone' } : {}),
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiOrigin}/api/:path*` },
    ];
  },
  async redirects() {
    return [{ source: '/admin/verifications', destination: '/platform-admin/verifications', permanent: false }];
  },
  poweredByHeader: false,
};
export default config;
