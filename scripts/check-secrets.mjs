#!/usr/bin/env node
// Fails when a secret-looking variable is exposed to the browser through a
// NEXT_PUBLIC_ prefix, in .env files or in source code.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";

const SECRET_WORDS = /(SECRET|SERVICE_ROLE|PRIVATE|API_KEY|PASSWORD|TOKEN)/;
const ALLOWED = new Set(["NEXT_PUBLIC_SUPABASE_ANON_KEY"]);
const problems = [];

function checkName(name, where) {
  if (name.startsWith("NEXT_PUBLIC_") && SECRET_WORDS.test(name) && !ALLOWED.has(name)) {
    problems.push(`${where}: ${name} looks like a secret but is public`);
  }
}

for (const f of [".env", ".env.local", ".env.example", ".env.production"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (m) checkName(m[1], f);
  }
}

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = path.join(dir, entry);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|mjs)$/.test(entry)) {
      const src = readFileSync(p, "utf8");
      for (const m of src.matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) checkName(m[0], p);
      if (/^\s*["']use client["']/.test(src) && /process\.env\.(?!NEXT_PUBLIC_|NODE_ENV\b)[A-Z]/.test(src)) {
        problems.push(`${p}: client component reads a server-only environment variable`);
      }
    }
  }
}
walk("src");

if (problems.length) {
  console.error("Secret exposure check failed:\n" + problems.map((p) => "  - " + p).join("\n"));
  process.exit(1);
}
console.log("Secret exposure check passed.");
