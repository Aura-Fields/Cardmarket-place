/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "**" }, // tighten to your CDN/storage domain in production
    ],
  },
};

module.exports = nextConfig;