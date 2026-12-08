import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["web-push"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
