import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

const nextConfig = {
  agentRules: false,
  poweredByHeader: false,
  // Docker image only (Dockerfile sets it); local `next start` keeps the normal build.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" } : {}),
  experimental: { useTypeScriptCli: true },
  async redirects() {
    return [{source: '/admin/sessions', destination: '/app/quan-tri/phien-dang-nhap', permanent: false}];
  },
  async headers() {
    return [
      "/:auth(dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau)",
      "/en/:auth(dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau)",
      "/app/:path*",
    ].map((source) => ({
      source, headers: [{ key: "Cache-Control", value: "no-store" }],
    }));
  },
};

export default { ...withNextIntl(nextConfig), redirects: nextConfig.redirects };
