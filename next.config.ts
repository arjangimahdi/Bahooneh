import type { NextConfig } from "next";
import { mockProvidersEnabled } from "./utils/mockProviders";

mockProvidersEnabled();

const nextConfig: NextConfig = {
    reactCompiler: true,
    serverExternalPackages: ["pino", "pino-pretty", "pino-loki", "prom-client"],
};

export default nextConfig;
