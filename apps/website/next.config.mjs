export default {
  agentRules: false,
  poweredByHeader: false,
  // Docker image only (Dockerfile sets it); local `next start` keeps the normal build.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" } : {}),
  experimental: { useTypeScriptCli: true },
  async headers() {
    return ["/:auth(dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau)", "/app/:path*"].map((source) => ({
      source, headers: [{ key: "Cache-Control", value: "no-store" }],
    }));
  },
};
