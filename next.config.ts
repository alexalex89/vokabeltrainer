import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Native SQLite driver must stay a runtime require so the standalone trace copies the .node binary.
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],
};

export default nextConfig;
