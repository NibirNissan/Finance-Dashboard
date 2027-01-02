# Expanse Tracker — Architecture

## Overview

Expanse Tracker is a full-stack SaaS expense tracking application built as a pnpm monorepo. It supports personal and family expense logging, manual bKash/Nagad payment verification, and role-based admin management.

---

## Stack

| Layer | Technology |
|---|---|
| Monorepo | pnpm workspaces |
| Frontend (web) | React 19 + Vite + Tailwind CSS v4 + Wouter |
| Frontend (mobile) | Expo (React Native) |
| API server | Express 5 (Node.js) |
| Database | **PostgreSQL 16** (Replit managed) |
| ORM | Drizzle ORM + drizzle-zod |
| Auth | Replit-managed Clerk (Google OAuth + email/password) |
| Validation | Zod v4 |
| API client | TanStack Query + orval-generated hooks |

---

## Database

**This project uses PostgreSQL — not MongoDB.**

The database connection is managed by Drizzle ORM using the `DATABASE_URL` environment variable (a standard PostgreSQL connection string). Replit provisions and manages the Postgres instance automatically.

```
DATABASE_URL=postgresql://user:password@host:5432/dbname
```

### Why PostgreSQL?
- The entire schema uses Drizzle ORM with typed tables, enums, and relations
- Every API route, query, migration, and type depends on Postgres-specific features (enums, timestamps with timezone, numeric precision)
- Switching to a document database (e.g. MongoDB) would require a full rewrite of every schema, query, and migration in the codebase

### Schema location
All table definitions live in `lib/db/src/schema/`:

| File | Table |
|---|---|
| `users.ts` | `users` — Clerk auth, roles, subscription, account type |
| `expenses.ts` | `expenses` — per-user expense records with type enum |
| `families.ts` | `families`, `family_members` — people who share one book of expenses; one family per person |
| `incomes.ts` | `incomes` — money earned (business, freelance, job), separate from expenses |
| `categories.ts` | `categories` — admin-managed categories |
| `pricing-plans.ts` | `pricing_plans` — subscription tiers |
| `system-settings.ts` | `system_settings` — global config incl. bKash/Nagad numbers |
| `payment-requests.ts` | `payment_requests` — bKash/Nagad manual payment submissions |
| `admin-logs.ts` | `admin_logs` — audit trail for admin actions |

### Migrations
Because Drizzle Kit's interactive push hangs when new PG enum types are involved, schema changes are applied via raw SQL:
```bash
psql "$DATABASE_URL" << 'EOF'
-- SQL here
EOF
```

---

## Packages

```
artifacts/
  api-server/          Express 5 API (port from $PORT)
  expanse-tracker/     React/Vite web app
  expanse-tracker-mobile/  Expo mobile app
lib/
  db/                  Drizzle schema + db client (exports usersTable, etc.)
  api-zod/             Zod validation schemas (server-side)
  api-client-react/    TanStack Query hooks (client-side, orval-generated)
```

---

## Auth Flow

1. Users sign in via Clerk (Google OAuth or email)
2. On first authenticated request, the API's `requireAuth` middleware JIT-provisions a local `users` row linked by `clerk_user_id`
3. New users (no `account_type` set) are redirected to `/onboarding` to pick "Single Person" or "Family" before reaching the dashboard
4. Session cookies carry the Clerk JWT — no Bearer tokens needed on the web frontend

---

## Family sharing

Each expense is in one of two books. `expenses.family_id` is null for a personal entry and set for one in the family's shared book; `user_id` is always who added it.

- The expense endpoints take `?book=family`. Without it they only ever return or create personal entries. `lib/books.ts` holds the rules for both books.
- Members change their own shared entries; the owner can change all of them. Incomes are never shared.
- The owner invites with a link (`/join/<code>`) that works for 7 days. A new link, or removing someone, ends the old one.
- When someone leaves, their entries stay in the family book. An owner who leaves hands the family to its longest-standing member. When the last person leaves, the family is deleted and each entry goes back to the personal book of whoever added it.
- Starting a family needs the `family` feature, and the owner's plan covers everyone in it. `familyIsOpen()` checks it: without it the book can be read, left and trimmed of members, but not added to or changed.
- In the web app, `useBook()` says which book is open. Anything that reads or saves expenses should pass `bookParams(book)`.

## Paid Plans

Adding expenses is free. `income` and `family` are paid features.

- The rule lives on the server, in `api-server/src/lib/plans.ts`: a feature is open for admins, for a paid plan whose `subscription_expiry` is ahead, or when the admin has switched its lock off (`system_settings.locked_features`).
- Routes use `requireFeature("income")` after `requireAuth`, or `await hasFeature(user, "family")`, both from `lib/features.ts`. A locked route answers 402 with `code: "upgrade_required"`.
- The web app gets the answer in `features` on `/api/user/profile`. Use `useFeature()` to check it, `<UpgradeCard>` to offer the upgrade and `paidPage()` to lock a whole page.
- Nothing is deleted when a plan ends. Locked entries come back when it is renewed.
- `pricing_plans.price` is in taka and is what people send. `price_usd` is only shown. A taka price of 0 means "not set yet", and the plan can't be bought.

## Site Design

`system_settings.site` holds the wording and colors changed in the admin panel's Design tab. Built-in values are in the web app's `lib/site.ts`, and allowed fields in the server's `lib/site.ts`. Read them with `useSite()`.

---

## Payment Flow

1. User selects a plan on `/pricing`. Only methods with a number in the admin settings are offered
2. They send money to that number and submit the Transaction ID
3. A `payment_requests` row is created with `status = 'pending'`
4. Admin reviews submissions in the Payments tab of `/admin`
5. On approval, the plan's months are added to any time left and an `admin_logs` entry is recorded. An approval can be taken back, which removes those months; a rejection can be approved later
6. The user sees a dashboard banner ("pending" / "rejected") until their plan activates

---

## Deployment target

The application is designed to deploy on **Render** (or similar Node.js-compatible platforms). Required environment variables:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `CLERK_PUBLISHABLE_KEY` | Clerk public key |
| `CLERK_SECRET_KEY` | Clerk server-side secret |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk public key for Vite frontend build |
| `ADMIN_EMAILS` | Optional. Comma-separated emails that become admins when they next open the app |
| `SESSION_SECRET` | Express session secret |
| `PORT` | Port for the API server (set automatically by Render) |
