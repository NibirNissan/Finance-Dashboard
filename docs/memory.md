# Project Memory — Expanse Tracker

> This file tracks the living state of the project. Update it after every significant task.
> Last updated: 2026-08-08

---

## What Is Working (Current Stable Features)

### Authentication — Clerk (Replit-managed)
- [x] **Google OAuth** — one-click sign-in via Google, handled by Clerk
- [x] **Email OTP / Magic Links** — passwordless sign-in via email code, handled by Clerk
- [x] **Email + Password** — traditional sign-in with email verification
- [x] Dedicated `/sign-in` and `/sign-up` pages with branded Clerk UI (stone/amber theme, DM Sans font, custom logo)
- [x] Session cookies — no `localStorage` JWT; Clerk cookies are sent automatically with same-origin API calls
- [x] JIT local user provisioning — on first Clerk sign-in, `requireAuth` fetches identity from Clerk and upserts a local `users` row (matching by email to migrate legacy JWT users)
- [x] `clerkUserId` column added to `users` table — links Clerk identity to local user record
- [x] `requireAuth` middleware uses `getAuth(req)` from `@clerk/express`; attaches `req.localUser` for all downstream routes
- [x] `requireAdmin` middleware checks `req.localUser.role === 'admin'`
- [x] Clerk proxy middleware mounted in Express (production-only forwarding via `/api/__clerk`)

### Expense Tracking
- [x] Create, list, update, delete expenses (auth-scoped per user via Clerk session)
- [x] Category is a dynamic `text` field (driven by the categories CMS)
- [x] Expense type: `recurring` or `one-time`
- [x] Monthly summary: total, transaction count, recurring/one-time split, per-category breakdown
- [x] Month navigation (previous/next) in dashboard
- [x] Filter expenses by category
- [x] PDF export (jsPDF + autotable) with summary + full expense list
- [x] Edit expense inline (PATCH)
- [x] Delete expense with confirmation modal
- [x] Add by voice (Bangla or English): the recording goes to `POST /api/expenses/from-speech`, where Gemini listens to it and picks out items and prices (a second model steps in when the first is out of quota), and nothing is saved until the person confirms the summary. While recording, the words show live: the browser streams the microphone to Gemini Live with a one-time token from `POST /api/expenses/live-captions` (`live-captions.ts`); these captions are only feedback and fail silently. Without `GEMINI_API_KEY`, or when Gemini fails, `spoken-expenses.ts` reads typed text or the browser's own speech recognition with built-in rules

### Family sharing
- [x] `/family`: start a family, invite with a link, see what each person spent this month, remove people, leave
- [x] "Only me / Family" switch above the expense pages once in a family; remembered on the device
- [x] Existing expenses stay personal; only what is added in the family book is shared. Income is never shared
- [x] Only the owner needs a paid plan; invited members join free. Without it the family book is read-only, and nothing is deleted

### Income (a separate ledger)
- [x] Expense / Income switch in the sidebar, and above the page on phones; the app reopens in the mode used last on that device (`ledger-mode.ts`)
- [x] Income lives in its own `incomes` table and `/api/incomes` routes and never enters expense totals
- [x] Three ways to earn: business, freelance, job. A person picks any number of them (`users.income_kinds`), and the form asks for a client, customer or company to match
- [x] Each payment: who paid, amount in taka, how it came, date, and optionally the work and a note
- [x] `/income` (month and year totals, who paid, how it came, for what, six-month chart), `/income/payments` (search and filters), `/income/clients` (total per payer)

### Dashboard
- [x] Greeting with user's first name
- [x] Dark/light mode toggle (persisted in `localStorage`)
- [x] Dynamic category colors (predefined palette + fallback cycle)
- [x] "By category" progress bars
- [x] Expense list (8 most recent for selected month) with edit/delete actions
- [x] Announcement banner (shown when admin enables it via Global Settings)
- [x] Sidebar navigation (Overview, Expenses, Insights, Recurring, Profile, Pricing, Admin Panel for admins); bottom tab bar on phones
- [x] `/expenses`: search and filter across every month
- [x] `/insights`: daily average, comparison with the month before, daily chart, change per category
- [x] `/recurring`: monthly costs, with the ones not added yet this month

### User Profile
- [x] View name, email (read-only — managed by Clerk), account type, phone
- [x] Edit name and phone
- [x] Sign out via Clerk `signOut()`

### Plans (see "Paid Plans" in architecture.md)
- [x] Free: expenses only. Monthly ($2.99) and Yearly ($24.99) open income and family sharing
- [x] `/pricing`: plans, manual bKash/Nagad payment with transaction ID, renewal, payment history

### Admin Panel (`/admin`)
- [x] **Overview:** revenue (from approved payments, by month), paying users, active users, and what is still missing before people can pay
- [x] **Users:** search, suspend, last use, amount paid, change plan by hand
- [x] **Payments:** search, approve, reject with a reason, take back
- [x] **Pricing:** dollar and taka price, length, label, order, on/off. A plan with payments can't be deleted
- [x] **Design:** app name, colors, home page and pricing page wording, with a live preview
- [x] **Categories**, **Settings** (payment numbers, which features are paid, announcement), **Activity Logs**

### CMS / Dynamic Configuration
- [x] `categories` table — admin-managed, drives expense form dropdown + monthly summary zero-fill
- [x] `pricing_plans` table — admin-managed, drives `/pricing` page and subscription upgrade
- [x] `system_settings` table (single row) — announcement banner + registration gate

### Landing Page
- [x] Public hero with CTA card (Sign In → `/sign-in`, Create free account → `/sign-up`)
- [x] Mini dashboard preview in CTA card
- [x] Feature cards, animated slideshow, "How It Works" section
- [x] Signed-in users auto-redirected to `/dashboard` (handled by `HomeRedirect` in App.tsx)

---

## Known Issues

- **Admin sign-in via Clerk:** The seeded admin (`admin@expanse.app`) needs to sign up via Clerk with the same email. The JIT provisioner will match by email and link the existing admin row (with `role = 'admin'`) to the new Clerk identity.
- **Category deletion is not guarded:** Deleting a category does not prevent existing expenses from referencing it. Those expenses still display correctly (free-text field) but won't appear in filter bar.
- **No pagination on expense list:** Dashboard shows only the 8 most recent expenses for the selected month. Older entries are in totals and PDF export.

---

## Next Steps (What We Are Building Next)

### High Priority
- [ ] **Mobile app** (Task #2 — currently merging): React Native / Expo companion app; will need Clerk Expo SDK integration (`@clerk/expo`).

### Medium Priority
- [ ] **Edit expense after logging** (Task #5 — proposed): Already works on web.
- [ ] **Native date picker** (Task #6 — proposed): Replace text date input with native picker.
- [ ] **In-dashboard subscription badge:** Show plan + expiry in sidebar footer with "Upgrade" CTA for free users.

### Low Priority / Future
- [ ] **Expense notes field:** Optional free-text note per expense (not yet in schema).
- [ ] **Category icon picker:** Visual emoji picker instead of free-text input in Category Manager.
- [ ] **Admin role promotion UI:** Grant/revoke admin roles from the Users tab.
- [ ] **Receipt email on subscription:** Transactional email when a user subscribes.
