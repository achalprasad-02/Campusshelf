import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  devIndicators: false,
  allowedDevOrigins: ["*.trycloudflare.com", "coat-nutrition-therapist-conditions.trycloudflare.com"],
};

export default nextConfig;
