# Red Indicator Client Portal

The agency's client portal: the team manages every client's work in one place, and each client logs in to follow their own account.

**Phase 1 (this release):** sign-in with email or username, roles (admin, team, client), client management, team assignment, client logins, internal notes, activity timeline, client portal home, Arabic and English with full RTL.

**Next phases:** content calendar with approvals and comments (phase 2), campaign reports and ad spend (phase 3), automatic Meta / Google Ads / Buffer sync (phase 4).

## Stack

| Part | Tool |
| --- | --- |
| App | Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4 |
| Database and auth | Supabase (PostgreSQL + Auth) |
| Security | Row Level Security on every table (see `supabase/migrations`) |
| Hosting | Vercel (recommended) |
| Brand | Montserrat + Tajawal, Red `#E31B22`, Charcoal `#111111` (from the brand kit) |

## Roles

| Role | Can do |
| --- | --- |
| **Admin** | Everything: all clients, create clients, create and disable users, assign the team. |
| **Team** | Sees and edits only the clients they are assigned to. Cannot create users or clients. |
| **Client** | Read-only access to their own account. Never sees internal notes, internal activity or other clients. |

These rules are enforced by the database itself (RLS), not only by the UI, so a bug in a page cannot leak one client's data to another. `supabase/tests/01_rls.sql` checks 37 of these rules.

## Setup (about 15 minutes)

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com) (choose the region closest to your clients).
2. **SQL Editor** → paste and run `supabase/migrations/20261221000001_foundation.sql`.
   (Or with the Supabase CLI: `supabase link` then `supabase db push`.)
3. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Accounts are only created from inside the portal.
4. **Project Settings → API Keys**: copy the project URL, the publishable key and the secret key.

### 2. Local run

```bash
cp .env.example .env.local     # then fill in the three Supabase values
npm install
node --env-file=.env.local scripts/create-admin.mjs "Your Name" you@red-indicator.com "a-strong-password"
npm run dev                    # http://localhost:3000
```

### 3. Deploy to Vercel

1. Push this folder to a private GitHub repository.
2. In Vercel: **Add New → Project**, import the repository.
3. Add the environment variables from `.env.example` (same values as `.env.local`).
4. Deploy, then add the domain `portal.red-indicator.com` under **Settings → Domains** and add the CNAME record it shows at your DNS provider.

## Environment variables

| Name | Where it is used |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser and server (safe to expose; RLS protects data) |
| `SUPABASE_SECRET_KEY` | Server only: creating users, username lookup at sign-in |
| `PORTAL_ACCESS_KEY` | Hidden link. When set, every page answers 404 until the visitor opens `/k/<key>` once on that device. |
| `PORTAL_LOGIN_EMAIL_DOMAIN` | Users created with a username only get a login address on this domain. No mail is sent to it. |

The legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` names also work.

## Project layout

```
src/
  app/
    login/                      sign-in (email or username)
    (app)/                      signed-in area, shared shell
      (staff)/dashboard         agency overview
      (staff)/clients           list, create, edit, client page (overview, team & logins, activity)
      (staff)/team              admin: team accounts
      portal/                   client home (staff can preview it with "View as client")
      account/                  profile, language, password
  components/                   UI kit, app shell, shared pieces
  lib/
    auth.ts                     current user + requireUser / requireStaff / requireAdmin
    data.ts                     all reads (go through RLS)
    actions/                    server actions for users and session
    i18n/                       ar / en dictionaries, RTL, date and money formatting
  proxy.ts                      session refresh + redirect to /login
supabase/
  migrations/                   schema, triggers, RLS
  tests/                        RLS test suite (plain PostgreSQL)
scripts/create-admin.mjs        bootstrap the first admin
```

## Tests

```bash
npm run lint && npx tsc --noEmit && npm run build
# RLS suite against any local PostgreSQL 15+:
PGHOST=localhost PGPORT=5432 PGUSER=postgres ./supabase/tests/run.sh
```

## Notes

- Activity entries are written by database triggers (client created, status changed, team changes, logins), so the timeline stays complete whatever screen made the change.
- Disabling a user bans them in Supabase Auth and also sets `is_active = false`, which makes RLS refuse their open sessions immediately.
- Files (phase 2) will live in object storage (Supabase Storage or Cloudflare R2); the database only keeps their links.
