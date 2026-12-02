# Security checklist

Internal admin portal. There is no public signup and no payment gateway.

## Done in the app

- The Supabase service-role key is read only in `src/lib/supabase/secret.js`, which is marked server-only. It is not prefixed with `NEXT_PUBLIC_`. The browser uses the publishable/anon key. The service-role client is created only in `src/lib/supabase/admin.js`, and only after an admin check, to add, remove, or change the role of a staff login. The seed script reads the same variable on your machine and does not print it.
- A person's role is read from `profiles.role`. It is never read from `user_metadata`. New profiles are created as `access`. The browser key cannot insert a profile or change a role.
- Every server action checks the session itself. Staff actions call `requireUser()`. Dashboard totals, settings, payment deletion, booking deletion, and user management call `requireAdmin()`. The proxy only keeps the session cookie fresh and sends signed-out visitors to the login page.
- Forms are checked with Zod before anything is written: dates, on-the-hour times inside the saved studio window (10:00–22:00 unless Settings says otherwise), amounts of zero or more, shoot type, payment mode, booking status, and text length.
- A booking total is recomputed with `priceBooking` in `src/lib/pricing.js`. A total or GST percent sent by the browser is ignored. GST percent comes from Settings. Postgres `save_booking` calculates the total again.
- Responses send HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and a Content-Security-Policy. `X-Powered-By` is off.
- `/robots.txt` disallows every path. Pages send `noindex, nofollow`.
- Login is limited to 10 attempts per address and 8 per address-plus-email in 15 minutes. Writes are limited to 40 per signed-in user per minute. The counter lives in the server process.
- Passwords are not written to logs. A failed staff-login create does not return the password. The new-user password field is masked.

## Row Level Security

Every app table has RLS enabled: `profiles`, `clients`, `settings`, `bookings`, `booking_segments`, `payments`, `audit_log`.

| Table | Who can do what |
| --- | --- |
| profiles | You can read your own row. Admins can read every row. The browser key cannot insert or update a profile. Role changes use the service-role key after an admin check. |
| clients | Staff can read and write. |
| settings | Staff can read. Admins can update. The row cannot be deleted. |
| bookings | Staff can read, create, and edit. Only admins can delete. |
| booking_segments | Staff can read and write, because `save_booking` runs as the signed-in user. |
| payments | Staff can read, add, and edit. Only admins can delete. |
| audit_log | Admins can read. The browser cannot insert rows. Triggers write the log. |

Gaps to know about:

- An access user can update a payment, or change segment rows, by calling the Supabase API directly. The screens do not offer that. Closing it means making `save_booking` run as the database owner and removing direct segment and payment updates. Do that in a later migration, not by editing policies in the dashboard by hand.
- Access users cannot read other people's profile rows, so a payment may not show the recorder's name for them. That hides staff email addresses.
- `dashboard_stats` is granted to signed-in users and refuses anyone who is not an admin inside the function.
- The service-role key bypasses all of these policies. Keep it on the server.

## What you do in Supabase

1. Authentication → Providers → Email: turn off public sign-ups if they are still on.
2. Authentication → MFA: require MFA for the admin account.
3. Authentication → Sessions: set a short refresh window you are comfortable with.
4. Project Settings → API: confirm the service-role / secret key is not in any frontend env var. If it was ever pasted into a chat, a screenshot, or a `NEXT_PUBLIC_` variable, rotate it, update `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` and in Vercel, then redeploy.
5. Database → Backups: turn on daily backups. On the free plan, export the database after schema changes.
6. Run any migration you have not applied yet (`20261123120000_hourly_segments.sql`, `20261123180000_ops.sql`, `20261125120000_profile_role_guard.sql`) in the SQL editor. "Success. No rows returned" is expected.

## What you do in Vercel

1. Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Do not mark the service-role key as exposed to the browser.
2. Do not put `SEED_ADMIN_PASSWORD` on Vercel. Run the seed once from your machine.
3. After rotating a Supabase key, update the Vercel variable and redeploy.
4. The rate limit is per server instance. One Vercel instance is enough for this studio. If you scale to several instances, move the limit to a shared store such as Upstash.
5. Keep the production site on HTTPS so HSTS applies.
