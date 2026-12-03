import type { NextConfig } from "next";

const localApiUrl = process.env.LOCAL_API_URL;

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  async rewrites() {
    if (!localApiUrl) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${localApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
