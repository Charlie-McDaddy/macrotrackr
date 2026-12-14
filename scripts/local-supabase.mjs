import { execFileSync, spawn } from "node:child_process";

// Forward only the public project URL and browser key to the Vite process.
const status = JSON.parse(execFileSync("pnpm", [
  "dlx", "supabase@2.122.1", "status", "-o", "json",
], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }));
const key = status.PUBLISHABLE_KEY || status.ANON_KEY;
if (!status.API_URL || !key) throw new Error("Run pnpm supabase:start first.");
const dev = spawn("pnpm", ["run", "dev:netlify"], {
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_AUTH_MODE: "supabase", VITE_SUPABASE_URL: status.API_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
  },
});
dev.on("exit", code => { process.exitCode = code ?? 1; });
