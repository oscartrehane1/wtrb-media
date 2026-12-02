import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  logging: { incomingRequests: { ignore: [/^\/api\/auth\/callback(?:\/|\?|$)/] } },
  async headers() {
    return [{ source: "/studio/:path*", headers: [
      { key: "Cache-Control", value: "private, no-store" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      // Keep same-origin form POSTs identifiable without sending external referrers.
      // Auth handler responses still use no-referrer, including the OAuth callback.
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    ] }];
  },
  images: {
    minimumCacheTTL: 60,
    localPatterns: [
      { pathname: "/media/**", search: "" },
      { pathname: "/opengraph-image", search: "" },
      ...["craghoppers-1.jpg", "clothing-brand-1.jpg", "arboriculture-comp-1.jpg"].map(filename => ({ pathname: `/api/photography/${filename}`, search: "" })),
      // Only these exact server-authenticated paths may use upload-version queries.
      ...["showreel", "work-02", "work-03", "work-04"].flatMap((slot) =>
        ["jpg", "webp"].map((extension) => ({ pathname: `/api/thumbnails/${slot}.${extension}` })),
      ),
      // The image route itself validates canonical project names and formats.
      ...["work-02", "work-03", "work-04"].flatMap((slot) =>
        ["jpg", "webp"].map((extension) => ({ pathname: `/api/thumbnails/${slot}-*.${extension}` })),
      ),
    ],
  },
};

export default nextConfig;
