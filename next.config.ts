import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/**": ["./src/lib/fonts/**"],
  },
};

export default nextConfig;