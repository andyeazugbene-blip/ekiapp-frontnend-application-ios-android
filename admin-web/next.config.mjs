/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Nobody may show the panel inside their own page and trick an admin into clicking.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        ],
      },
    ];
  },
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'https://ekiapp-backend.vercel.app/api/:path*',
      },
    ];
  },
  // The panel uses plain <img> tags, so Next's image service stays off.
  images: { unoptimized: true },
  webpack: (config, { dev }) => {
    // The admin panel is showing intermittent Windows-only cache corruption
    // around `.next/server/vendor-chunks/@swc.js`. Disabling webpack's
    // persistent cache in dev keeps the build graph stable.
    if (dev) {
      config.cache = false;
    }
    return config;
  },
};

export default nextConfig;
