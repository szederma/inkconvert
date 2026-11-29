# Auth email templates

Professional HTML for Supabase Auth emails lives here.

Hosted free-tier projects cannot push these via the CLI without a custom SMTP provider or a paid plan. Until then:

1. Open [Auth → Email Templates](https://supabase.com/dashboard/project/reccrgwhbyihmqgaslnz/auth/templates).
2. Paste `confirmation.html` into **Confirm signup** (subject: `Your InkConvert confirmation code`).
3. Paste `recovery.html` into **Reset password** (subject: `Reset your InkConvert password`).

Both templates show an 8-digit `{{ .Token }}` and a confirmation link. The app’s `/verify-email` page accepts that code.
