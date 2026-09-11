/** @type {import('next').NextConfig} */
const nextConfig = {
  // Enable image optimization
  images: {
    // IMPORTANT: only allow the actual image host(s) this site uses.
    // A wildcard "**" hostname lets ANYONE call
    // /_next/image?url=<any-https-url>&w=3840&q=100 and make your server
    // download + resize arbitrary images on their behalf - a well-known
    // way to rack up huge memory/CPU/egress costs on a Next.js server
    // that nobody in the codebase actually needed, since all product
    // images come from Cloudinary.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
    // Trimmed to what this site actually renders at (max container width
    // is ~512-800px anywhere images are shown). 1920/2048 breakpoints were
    // being generated (in both avif and webp) for images that never
    // render anywhere near that size.
    deviceSizes: [640, 750, 828, 1080, 1200],
    // Specify allowed image formats
    formats: ["image/avif", "image/webp"],
    // Cloudinary URLs already embed a version segment, so a new upload
    // gets a new URL automatically - it's safe to cache optimized
    // variants for a long time instead of the 60s default, which was
    // forcing constant re-fetch-and-reprocess of the same images.
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 days
  },
  // Production optimizations
  poweredByHeader: false,
  // Compress responses
  compress: true,
  // Generate ETags for caching
  generateEtags: true,
  // Trailing slash for consistent routing
  trailingSlash: false,
  // Production standalone output for smaller deployment footprint
  output: "standalone",
};

module.exports = nextConfig;