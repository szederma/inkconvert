/**
 * Finish InkConvert setup on reccrgwhbyihmqgaslnz ONLY.
 * Uses publishable + secret keys from env / .env.local
 */
import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const REF = "reccrgwhbyihmqgaslnz";
const BASE = `https://${REF}.supabase.co`;
const EXPECTED = BASE;

function loadEnvLocal() {
  const p = resolve(dirname(fileURLToPath(import.meta.url)), "../.env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (!m) continue;
    const k = m[1].trim();
    const v = m[2].trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (url !== EXPECTED) {
  console.error("Refusing: NEXT_PUBLIC_SUPABASE_URL must be", EXPECTED);
  process.exit(1);
}
if (!pub || !secret) {
  console.error("Need NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}

async function api(path, { method = "GET", key = secret, body } = {}) {
  const r = await fetch(BASE + path, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { ok: r.ok, status: r.status, json };
}

async function ensureBuckets() {
  const buckets = [
    { id: "calibrations", name: "calibrations", public: false, file_size_limit: 52428800 },
    { id: "outputs", name: "outputs", public: false, file_size_limit: 52428800 },
    { id: "templates", name: "templates", public: true, file_size_limit: 20971520 },
  ];
  const listed = await api("/storage/v1/bucket");
  const existing = new Set((listed.json || []).map((b) => b.id || b.name));
  for (const b of buckets) {
    if (existing.has(b.id)) {
      console.log("bucket exists:", b.id);
      continue;
    }
    const res = await api("/storage/v1/bucket", { method: "POST", body: b });
    console.log("create bucket", b.id, res.status, res.json);
  }
}

async function checkTables() {
  const r = await api("/rest/v1/profiles?select=id&limit=1", { key: pub });
  if (r.status === 200 || r.status === 206) return true;
  // unauthenticated empty with RLS often 200 []; missing table is 404 PGRST205
  if (r.status === 404 && String(r.json?.code || "").includes("PGRST")) return false;
  if (r.status === 401 || r.status === 403) {
    // table may exist
    return true;
  }
  console.log("profiles check", r.status, r.json);
  return false;
}

async function applySqlViaManagementToken() {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) return false;
  const sql = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), "../supabase/migrations/20260328120000_inkconvert_schema.sql"),
    "utf8",
  );
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: sql }),
  });
  const text = await r.text();
  console.log("management SQL", r.status, text.slice(0, 500));
  return r.ok;
}

async function applySqlViaDatabaseUrl() {
  const dbUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!dbUrl) return false;
  // dynamic import pg if available
  let pg;
  try {
    pg = await import("pg");
  } catch {
    console.log("Installing pg…");
    const { execSync } = await import("child_process");
    execSync("npm install pg --no-save", { stdio: "inherit" });
    pg = await import("pg");
  }
  const sql = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), "../supabase/migrations/20260328120000_inkconvert_schema.sql"),
    "utf8",
  );
  const client = new pg.default.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(sql);
    console.log("Schema applied via DATABASE_URL");
    return true;
  } finally {
    await client.end();
  }
}

console.log("Target:", EXPECTED);
await ensureBuckets();
const hasTables = await checkTables();
if (hasTables) {
  console.log("Tables already present.");
  process.exit(0);
}

console.log("Tables missing — trying SQL apply…");
if (await applySqlViaManagementToken()) process.exit(0);
if (await applySqlViaDatabaseUrl()) process.exit(0);

console.log(`
Could not run SQL automatically (need one of):
  A) SUPABASE_ACCESS_TOKEN  (https://supabase.com/dashboard/account/tokens)
  B) DATABASE_URL           (Project Settings → Database → Connection string URI)

Buckets are created. Paste migration SQL in the SQL editor as fallback:
  supabase/migrations/20260328120000_inkconvert_schema.sql
`);
process.exit(2);
