import { isBuiltin } from "node:module";
import { build } from "esbuild";

// Include the pnpm-locked packages so Supabase needs only the generated module
// and Deno's Node built-ins. CommonJS packages such as pino use require().
await build({
  entryPoints: ["supabase/functions/api/handler.ts"],
  outfile: "supabase/functions/api/bundle.js",
  bundle: true,
  platform: "node",
  mainFields: ["module", "main"],
  format: "esm",
  target: "es2022",
  tsconfig: "backend/tsconfig.json",
  define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
  plugins: [{
    name: "deno-builtins",
    setup(builder) {
      builder.onResolve({ filter: /^[a-z]/ }, ({ path }) => {
        if (isBuiltin(path) && !path.startsWith("node:")) {
          return { path: "node:" + path, external: true };
        }
      });
    },
  }],
});
