import { readFileSync } from "fs";

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error("Missing SUPABASE_ACCESS_TOKEN. Create one at https://supabase.com/dashboard/account/tokens");
  process.exit(1);
}
const sql = readFileSync(
  new URL("../supabase/migrations/20260328140000_hands_languages.sql", import.meta.url),
  "utf8",
);

const r = await fetch("https://api.supabase.com/v1/projects/reccrgwhbyihmqgaslnz/database/query", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ query: sql }),
});
console.log("migration", r.status, await r.text());

const check = await fetch("https://api.supabase.com/v1/projects/reccrgwhbyihmqgaslnz/database/query", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    query:
      "select column_name, data_type from information_schema.columns where table_schema='public' and table_name='hands' and column_name='languages'",
  }),
});
console.log("check", await check.text());
