/**
 * Apply InkConvert schema to project reccrgwhbyihmqgaslnz ONLY.
 *
 * Usage:
 *   set SUPABASE_ACCESS_TOKEN=sbp_...
 *   node scripts/apply-schema.mjs
 *
 * Token: https://supabase.com/dashboard/account/tokens
 */
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const PROJECT_REF = "reccrgwhbyihmqgaslnz";
const EXPECTED_URL = `https://${PROJECT_REF}.supabase.co`;
const token = process.env.SUPABASE_ACCESS_TOKEN;

if (!token) {
  console.error("Missing SUPABASE_ACCESS_TOKEN. Create one at https://supabase.com/dashboard/account/tokens");
  process.exit(1);
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(
  resolve(__dirname, "../supabase/migrations/20260328120000_inkconvert_schema.sql"),
  "utf8",
);

const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ query: sql }),
});

const body = await res.text();
if (!res.ok) {
  console.error("Failed applying schema to", EXPECTED_URL);
  console.error(res.status, body);
  process.exit(1);
}
console.log("Schema applied to", EXPECTED_URL);
console.log(body.slice(0, 500));
