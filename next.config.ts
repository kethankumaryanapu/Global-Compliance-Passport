import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const gcpBackendUrl = (
  process.env.GCP_BACKEND_URL ||
  process.env.NEXT_PUBLIC_GCP_BACKEND_URL ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  turbopack: {
    root: projectRoot,
  },
  async rewrites() {
    return [
      {
        source: "/api/gcp/:path*",
        destination: `${gcpBackendUrl}/api/gcp/:path*`,
      },
    ];
  },
};

export default nextConfig;
