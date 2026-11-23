export default {
  agentRules: false,
  poweredByHeader: false,
  experimental: { useTypeScriptCli: true },
  async headers() {
    return ["/:auth(dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau)", "/app/:path*"].map((source) => ({
      source, headers: [{ key: "Cache-Control", value: "no-store" }],
    }));
  },
};
