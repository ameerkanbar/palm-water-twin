import { existsSync, readFileSync } from "node:fs";

// Reads .env.local (Supabase URL and publishable key) and .env.test.local
// (test accounts, never committed) from the project folder.
export const env = {};
for (const file of [".env.local", ".env.test.local"]) {
  if (!existsSync(file)) throw new Error(`${file} is missing. See tests/README.md.`);
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) env[match[1]] = match[2];
  }
}
