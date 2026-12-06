export default {
  agentRules: false,
  poweredByHeader: false,
  experimental: { useTypeScriptCli: true },
  async redirects() {
    return [{source: '/admin/sessions', destination: '/app/quan-tri/phien-dang-nhap', permanent: false}];
  },
  async headers() {
    return ["/:auth(dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau)", "/app/:path*"].map((source) => ({
      source, headers: [{ key: "Cache-Control", value: "no-store" }],
    }));
  },
};
