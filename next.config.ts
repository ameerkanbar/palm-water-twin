import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // English is the default language for judging; Arabic lives at /ar.
  // The team once had its own sign-in page; everyone now signs in at /{lang}/login.
  async redirects() {
    return [
      { source: "/", destination: "/en", permanent: false },
      { source: "/:lang(en|ar|ur)/dashboard/login", destination: "/:lang/login", permanent: false },
    ];
  },
};

export default nextConfig;
