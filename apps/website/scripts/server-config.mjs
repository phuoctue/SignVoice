export function nextArgs(mode, env) {
  const port = env.PORT ?? "3002";
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535");
  }
  const host = env.WEBSITE_HOST ?? "127.0.0.1";
  if (!host || host.trim() !== host || host.startsWith("-")) {
    throw new Error("WEBSITE_HOST must be a valid bind hostname");
  }
  return [mode, "--hostname", host, "--port", port];
}
