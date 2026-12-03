import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/**": ["./src/lib/fonts/**"],
  },
};

export default nextConfig;