import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    reactCompiler: true,
    serverExternalPackages: ["pino", "pino-pretty", "pino-loki", "prom-client"],
};

export default nextConfig;
