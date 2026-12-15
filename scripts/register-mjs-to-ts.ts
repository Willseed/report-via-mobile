import { registerHooks } from 'node:module';

const localTypeScript = new Map([
  ['./agent-search.mjs', './agent-search.ts'],
  ['./collect-style-hashes.mjs', './collect-style-hashes.ts'],
  ['./link-headers.mjs', './link-headers.ts'],
  ['./verify-edge-deployment.mjs', './verify-edge-deployment.ts'],
  ['./web-bot-auth.mjs', './web-bot-auth.ts'],
  ['./write-style-csp.mjs', './write-style-csp.ts'],
  ['../worker/link-headers.mjs', '../worker/link-headers.ts'],
]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const mapped = localTypeScript.get(specifier);

    if (!mapped) {
      return nextResolve(specifier, context);
    }

    return nextResolve(new URL(mapped, context.parentURL).href, context);
  },
});
