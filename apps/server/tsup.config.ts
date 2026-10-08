import { defineConfig } from 'tsup';

// Bundle the workspace core (shipped as TS source) into a single runnable file.
export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  clean: true,
  sourcemap: true,
  // Bundle every dependency so the production image needs no node_modules.
  noExternal: [/.*/],
  external: ['node:sqlite'],
  removeNodeProtocol: false,
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
