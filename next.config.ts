import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
  outputFileTracingIncludes: {
    "/**": ["./db/migrations/**/*", "./data/aegis.json"],
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
      allowedOrigins: ["succession.techhubafrica.org", "localhost:3000", "127.0.0.1:3000"],
    },
  },
};

export default nextConfig;
