# InkConvert

Type text → download a `.goodnotes` notebook in **your** handwriting (real erasable ink).

## Supabase (locked)

Use **only** this project:

- URL: `https://reccrgwhbyihmqgaslnz.supabase.co`
- Ref: `reccrgwhbyihmqgaslnz`

### Setup

1. Copy `.env.example` → `.env.local` and paste the **anon** / publishable key from  
   [API settings](https://supabase.com/dashboard/project/reccrgwhbyihmqgaslnz/settings/api).

2. Apply the schema (SQL editor, or CLI):

   - Dashboard → SQL → paste `supabase/migrations/20260328120000_inkconvert_schema.sql` → Run  
   - Or: create a [personal access token](https://supabase.com/dashboard/account/tokens), then:

   ```bash
   set SUPABASE_ACCESS_TOKEN=sbp_...
   npm run db:schema
   ```

3. In Auth settings, enable Email provider (password). Confirm-email can stay on.

4. `npm install && npm run dev`

## Flow

1. Sign up → Onboarding  
2. Download character sheet → fill in GoodNotes → upload `.goodnotes`  
3. Create → preview → download notebook  

Demo handwriting is available in Create until your sheet is complete.
