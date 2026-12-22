import type { NextConfig } from "next";

// /sb/* -> Supabase, so the browser only talks to this site (some internet providers block *.supabase.co)
const sb = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
// on the website's own database (LOCAL_AUTH=1) login and proof images are served by this site itself
const local = process.env.LOCAL_AUTH === "1"
  ? [
      { source: "/sb/auth/v1/:path*", destination: "/api/local-auth/:path*" },
      { source: "/sb/storage/v1/:path*", destination: "/api/local-storage/:path*" },
    ]
  : [];

const nextConfig: NextConfig = {
  async rewrites() {
    return sb ? [...local, { source: "/sb/:path*", destination: `${sb}/:path*` }] : local;
  },
};

export default nextConfig;
