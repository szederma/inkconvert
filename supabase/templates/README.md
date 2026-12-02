# Auth email templates

Professional HTML for Supabase Auth emails.

## Apply to production

```bash
npx supabase config push --yes
```

Or paste manually in [Auth → Email Templates](https://supabase.com/dashboard/project/reccrgwhbyihmqgaslnz/auth/templates):

1. **Confirm signup** · subject `Your InkConvert confirmation code` · `confirmation.html`
2. **Reset password** · subject `Reset your InkConvert password` · `recovery.html`

Both templates lead with the 8-digit `{{ .Token }}` (matches the app’s `/verify-email` flow) and include a one-click `{{ .ConfirmationURL }}` button.
