import { registerHooks } from "node:module";

// Next's extensionless subpaths are resolved by its bundler; plain Node tests need the .js entrypoints.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^next\/[\w/-]+$/.test(specifier)) {
      try { return nextResolve(`${specifier}.js`, context); } catch { /* Try the original package export. */ }
    }
    return nextResolve(specifier, context);
  },
});
