import type { NextConfig } from "next";

const apiOrigin = process.env.ORDER_API_ORIGIN || "http://127.0.0.1:4110";
const apiPrefixes = ["api/v1", "bt-business", "external", "v1", "discounts", "common", "tmf", "bt"];

const nextConfig: NextConfig = {
  basePath: "/order",
  allowedDevOrigins: ["127.0.0.1", "44.215.19.140"],
  async redirects() {
    return [{ source: "/", destination: "/order", basePath: false, permanent: false }];
  },
  async rewrites() {
    return {
      beforeFiles: apiPrefixes.map((prefix) => ({
        source: `/${prefix}/:path*`,
        destination: `${apiOrigin}/${prefix}/:path*`,
        basePath: false as const,
      })),
    };
  },
};

export default nextConfig;
