import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const url = new URL(process.env.VITE_SUPABASE_URL ?? "");
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
if (url.protocol !== "https:" || url.origin !== process.env.VITE_SUPABASE_URL) {
  throw new Error("Set VITE_SUPABASE_URL to the HTTPS project origin without a trailing slash.");
}
if (!key.startsWith("sb_publishable_")) {
  throw new Error("Set VITE_SUPABASE_PUBLISHABLE_KEY to a Supabase publishable key.");
}

execFileSync("pnpm", ["run", "build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_AUTH_MODE: "supabase",
    VITE_APP_URL: process.env.VITE_APP_URL || process.env.URL,
  },
});

const file = "frontend/dist/_headers";
const headers = readFileSync(file, "utf8");
if (!headers.includes("connect-src 'self'")) throw new Error("Missing connect-src policy");
writeFileSync(file, headers.replace("connect-src 'self'", `connect-src 'self' ${url.origin}`));
