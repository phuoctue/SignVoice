export default {
  agentRules: false,
  poweredByHeader: false,
  experimental: { useTypeScriptCli: true },
  async headers() {
    return [{
      source: "/:auth(dang-nhap|dang-ky|quen-mat-khau)",
      headers: [{ key: "Cache-Control", value: "no-store" }],
    }];
  },
};
