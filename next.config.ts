import type { NextConfig } from "next";

// /sb/* -> Supabase, so the browser only talks to this site (some internet providers block *.supabase.co)
const sb = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return sb ? [{ source: "/sb/:path*", destination: `${sb}/:path*` }] : [];
  },
};

export default nextConfig;
