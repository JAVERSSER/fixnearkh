import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@fixnear/ui", "@fixnear/core", "@fixnear/mock-data", "@fixnear/supabase", "@fixnear/comms"],
  env: { NEXT_PUBLIC_AUTH_COOKIE: "fixnear-customer-auth" },
  poweredByHeader: false,
  // Dev only: lets phones on the local network load the dev server by IP.
  allowedDevOrigins: ["192.168.*.*"],
  async redirects() {
    return [
      { source: "/jobs", destination: "/bookings", permanent: true },
      { source: "/requests", destination: "/bookings", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default config;
