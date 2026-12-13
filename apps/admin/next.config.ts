import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@fixnear/ui", "@fixnear/core", "@fixnear/mock-data", "@fixnear/supabase"],
  // Own cookie name: admin, customer and technician can be signed in side by side on localhost.
  env: { NEXT_PUBLIC_AUTH_COOKIE: "fixnear-admin-auth" },
  poweredByHeader: false,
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
