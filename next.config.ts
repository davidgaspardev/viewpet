import type { NextConfig } from "next";

import { imageRemotePatterns } from "./src/lib/utils/image-hosts";

const nextConfig: NextConfig = {
  webpack: (config) => {
    config.experiments = { ...config.experiments, asyncWebAssembly: true };
    return config;
  },
  images: {
    // Only the storage the app writes to (plus the sample data). Read at build
    // time: changing these variables needs a new build.
    remotePatterns: imageRemotePatterns(process.env),
  },
  async headers() {
    return [
      {
        // The admin page relies on cached Basic-auth credentials, so keep it
        // out of other sites' iframes (clickjacking on the Generate button).
        source: "/admin",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
  experimental: {
    serverActions: {
      // Pet picture uploads cap at 5 MB (see MAX_IMAGE_BYTES in src/lib/blobs.ts).
      // The multipart envelope adds overhead, so 6 MB leaves a comfortable margin.
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
