import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { nextArgs } from "./server-config.mjs";

const require = createRequire(import.meta.url);
const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), ...nextArgs(process.argv[2], process.env)], {
  stdio: "inherit",
});
child.once("exit", (code) => process.exitCode = code ?? 1);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => child.kill(signal));
}
