# InkConvert setup (required once)

Cursor’s Supabase MCP is currently linked to a **different** project. Do not use MCP apply_migration until it shows:

`https://reccrgwhbyihmqgaslnz.supabase.co`

## 1. Env keys

1. Open [API settings](https://supabase.com/dashboard/project/reccrgwhbyihmqgaslnz/settings/api)
2. Copy the **anon** `public` key
3. Create `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://reccrgwhbyihmqgaslnz.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=paste-anon-key-here
```

## 2. Apply schema

Open [SQL editor](https://supabase.com/dashboard/project/reccrgwhbyihmqgaslnz/sql/new), paste the full contents of:

`supabase/migrations/20260328120000_inkconvert_schema.sql`

Run it.

Or with a personal access token:

```bash
set SUPABASE_ACCESS_TOKEN=sbp_...
npm run db:schema
```

## 3. Auth

Authentication → URL Configuration (or `npx supabase config push --yes` from this repo):

- Site URL: `https://inkconvert.vercel.app`
- Redirect allow list should include:
  - `https://inkconvert.vercel.app/**`
  - `https://*.vercel.app/**` (preview deployments)
  - `http://localhost:3010/**`
  - `http://127.0.0.1:3010/**`
  - `http://YOUR_LAN_IP:3010/**` (e.g. `http://192.168.1.130:3010/**`)

Email provider enabled. For local phone testing, autoconfirm may be on.

## 4. Run

```bash
npm run dev
```

Phone / LAN: open `http://YOUR_LAN_IP:3010` (same Wi‑Fi). `next.config.ts` sets `allowedDevOrigins` from your machine’s LAN IPs so Next.js 16 allows client JS on that host. Restart `npm run dev` after your IP changes.
